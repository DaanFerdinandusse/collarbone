// The route handlers an app re-exports, one line per route file (docs/architecture.md section 13).
//
//   POST /api/chats/[chatId]/messages  send one user message: take the turn lock, start the run, stream it
//   GET  /api/chats/[chatId]/stream    re-attach to the running turn (?startIndex=<UI chunks held>); 204 idle
//   POST /api/chats/[chatId]/stop      stop the running turn
//   GET  /api/chats/[chatId]           the chat snapshot (healed), for the session's refresh
//   GET  /api/docs/[docId]             the document, or ?since=<seq> the log entries after seq
//   POST /api/docs/[docId]/ops         a human submission (the actor is set here, never by the body)
//   POST /api/files, GET /api/files/[fileId]   attachments (PDF or image, max 10 MB)
//   POST /api/workspaces               a new document and its chat (scripts and end-to-end tests)
//
// Errors are JSON { error: "<code>", message } with a status; `message` is written for the person.

import { createUIMessageStreamResponse, type UIMessage, type UIMessageChunk } from "ai"
import { after } from "next/server"
import { start } from "workflow/api"
import { z, ZodError } from "zod"

import { MAX_FILE_BYTES } from "../db/schema"
import { DocNotFoundError } from "../db/store"
import type { ChatRow, ChatTurnRow } from "../db/chat-store"
import { submissionSchema } from "../doc/ops"
import type { Submission } from "../doc/types"
import { cancelRun, healChat, reconcileEndedTurn, runState, START_FAILED } from "./heal"
import { stopHook, stopTokenFor } from "./hooks"
import { fileUrl } from "./messages"
import { modelProblemNow } from "./model"
import { stores, type Stores } from "./server-context"
import { assistantMessageIdFor, messageToUIChunks, type ChatMessageMetadata } from "./stream"
import { resolveDuplicateTurn, resolveStreamBinding } from "./turn-state"
import { turnUIStream } from "./turn-stream"
import { agentTurn } from "./workflow"

export class RouteError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = "RouteError"
  }
}

type Params<K extends string> = { params: Promise<Record<K, string>> }
export type RouteHandler<K extends string = never> = (request: Request, context: Params<K>) => Promise<Response>

function route<K extends string>(handler: (request: Request, params: Record<K, string>, s: Stores) => Promise<Response>): RouteHandler<K> {
  return async (request, context) => {
    try {
      return await handler(request, await context.params, await stores())
    } catch (error) {
      if (error instanceof RouteError) return Response.json({ error: error.code, message: error.message }, { status: error.status })
      if (error instanceof ZodError) return Response.json({ error: "bad_request", message: "The request could not be read." }, { status: 400 })
      if (error instanceof DocNotFoundError) return Response.json({ error: "not_found:doc", message: "This document does not exist." }, { status: 404 })
      console.error(`[collarbone] ${request.method} ${new URL(request.url).pathname} failed`, error)
      return Response.json({ error: "internal", message: "Something went wrong on our side. Try again." }, { status: 500 })
    }
  }
}

const NO_STORE = { "cache-control": "no-store" }
const RUN_ID_WAIT_MS = 5_000
const SET_RUN_ATTEMPTS = 4
const CANCEL_FALLBACK_MS = 15_000
const CANCEL_CONFIRM_MS = 20_000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const promptSchema = z.object({
  message: z.object({
    id: z.string().min(1).max(100),
    role: z.literal("user"),
    parts: z
      .array(z.looseObject({ type: z.string() }))
      .max(20)
      .transform((parts) => parts.filter((part): part is { type: "text"; text: string } => part.type === "text" && typeof part.text === "string")),
  }),
  turnId: z.uuid(),
  fileIds: z.array(z.string().min(1).max(100)).max(10).optional(),
})

const streamQuerySchema = z.object({ startIndex: z.coerce.number().int().min(0).default(0) })
const sinceSchema = z.object({ since: z.coerce.number().int().min(0).optional() })
/** The run a reconnect was reading (the transport appends ?startIndex itself, so this is a header). */
export const RUN_HEADER = "x-chat-run-id"

async function loadChat(s: Stores, chatId: string): Promise<ChatRow> {
  const row = await s.chats.getChat(chatId)
  if (!row) throw new RouteError("not_found:chat", 404, "This chat does not exist.")
  return row
}

function streamResponse(chatId: string, runId: string, turnId: string, uiStartIndex = 0): Response {
  return createUIMessageStreamResponse({
    stream: turnUIStream({ runId, turnId, uiStartIndex }),
    headers: { "x-workflow-run-id": runId, "x-chat-id": chatId, ...NO_STORE },
  })
}

/** A finished turn's saved answer through the same stream protocol; no run starts. */
function outcomeResponse(chatId: string, turn: ChatTurnRow, messages: readonly UIMessage[]): Response {
  const messageId = assistantMessageIdFor(turn.turnId)
  const chunks = messageToUIChunks(
    messages.find((m) => m.id === messageId),
    { messageId, errorText: turn.status === "failed" ? (turn.error ?? "The last reply failed.") : undefined },
  )
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  return createUIMessageStreamResponse({
    stream,
    // The transport requires a run id: the turn's own, never a new one.
    headers: { "x-workflow-run-id": turn.runId ?? "none", "x-chat-id": chatId, "x-chat-turn": "replay", ...NO_STORE },
  })
}

/** The user message as stored: its text, the attachments as file parts, the turn in metadata. */
async function storedUserMessage(s: Stores, chat: ChatRow, input: z.infer<typeof promptSchema>): Promise<UIMessage> {
  const text = input.message.parts.map((part) => part.text).join("\n").trim()
  const files = []
  for (const fileId of input.fileIds ?? []) {
    const file = await s.chats.getFile(fileId)
    if (!file || file.chatId !== chat.id) throw new RouteError("bad_request:file", 400, "An attachment is missing. Attach it again.")
    files.push({ type: "file" as const, mediaType: file.mediaType, url: fileUrl(file.id), filename: file.name })
  }
  if (!text && files.length === 0) throw new RouteError("bad_request:chat", 400, "Write a message first.")
  const metadata: ChatMessageMetadata = { turnId: input.turnId, createdAt: new Date().toISOString(), ...(files.length ? { fileIds: input.fileIds } : {}) }
  return {
    id: input.message.id,
    role: "user",
    parts: [...files, ...(text ? [{ type: "text" as const, text }] : [])],
    metadata,
  }
}

type Handoff = { kind: "started"; runId: string } | { kind: "busy" } | { kind: "known"; turn: ChatTurnRow } | { kind: "start_failed" }

/**
 * Lock, start() and run registration as one promise that does not depend on the request, so a
 * client that disconnects mid-handoff cannot leave a locked chat without a run.
 */
async function handOff(s: Stores, chatId: string, turnId: string, message: UIMessage): Promise<Handoff> {
  const lock = await s.chats.takeTurnLock(chatId, turnId, message)
  if (lock.kind === "busy" || lock.kind === "missing") return { kind: "busy" }
  if (lock.kind === "known") return { kind: "known", turn: lock.turn }
  let runId: string
  try {
    runId = (await start(agentTurn, [{ chatId, turnId }])).runId
  } catch (error) {
    console.error(`[chat ${chatId}] start failed`, error)
    await s.chats.markTurnFailed(chatId, turnId, START_FAILED).catch(() => {})
    await s.chats.releaseTurn(chatId, turnId, { status: "failed", lastError: START_FAILED }).catch(() => {})
    return { kind: "start_failed" }
  }
  // The run is live; its id must land, or a heal would take the lock for an orphan.
  for (let attempt = 1; attempt <= SET_RUN_ATTEMPTS; attempt++) {
    try {
      await s.chats.setActiveRun(chatId, turnId, runId)
      break
    } catch (error) {
      if (attempt === SET_RUN_ATTEMPTS) console.error(`[chat ${chatId}] could not store run ${runId}`, error)
      else await sleep(200 * attempt)
    }
  }
  return { kind: "started", runId }
}

/** A prompt whose turn id is already recorded: never a second run. */
async function duplicateResponse(s: Stores, chatId: string, turn: ChatTurnRow): Promise<Response> {
  const chat = await loadChat(s, chatId)
  const decision = resolveDuplicateTurn({ chatId, turnId: turn.turnId, turn, chat })
  switch (decision.kind) {
    case "foreign":
      throw new RouteError("bad_request:chat", 400, "That message belongs to another chat. Reload the page.")
    case "stream":
      return streamResponse(chatId, decision.runId, turn.turnId)
    case "wait": {
      const deadline = Date.now() + RUN_ID_WAIT_MS
      while (Date.now() < deadline) {
        const row = await s.chats.getChat(chatId)
        if (row?.activeTurnId !== turn.turnId) break
        if (row.activeRunId) return streamResponse(chatId, row.activeRunId, turn.turnId)
        await sleep(250)
      }
      throw new RouteError("conflict:chat", 409, "A reply is still starting. Wait a moment and reload.")
    }
    case "outcome":
      return outcomeResponse(chatId, (await s.chats.getTurn(turn.turnId)) ?? turn, chat.messages)
  }
}

const postMessage = route<"chatId">(async (request, { chatId }, s) => {
  const input = promptSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) throw new RouteError("bad_request:chat", 400, "The message could not be read. Reload the page and send it again.")
  const problem = await modelProblemNow()
  if (problem) throw new RouteError("unavailable:model", 503, problem)
  const chat = await healChat(s.chats, await loadChat(s, chatId))
  const recorded = await s.chats.getTurn(input.data.turnId)
  if (recorded) return duplicateResponse(s, chat.id, recorded)

  const message = await storedUserMessage(s, chat, input.data)
  const handoff = handOff(s, chat.id, input.data.turnId, message)
  after(handoff.catch((error: unknown) => console.error(`[chat ${chat.id}] handoff failed`, error)))
  const result = await handoff
  switch (result.kind) {
    case "started":
      return streamResponse(chat.id, result.runId, input.data.turnId)
    case "known":
      return duplicateResponse(s, chat.id, result.turn)
    case "start_failed":
      throw new RouteError("unavailable:chat", 503, START_FAILED)
    case "busy":
      throw new RouteError("conflict:chat", 409, "A reply is still running. Wait for it to finish or stop it first.")
  }
})

// Binding: a cursor only means something for the run it was counted on. When the chat moved on to
// another run, 205 tells the client to re-read the transcript and attach from chunk 0.
const getStream = route<"chatId">(async (request, { chatId }, s) => {
  const row = await loadChat(s, chatId)
  const query = streamQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  const binding = resolveStreamBinding({
    activeRunId: row.activeRunId,
    activeTurnId: row.activeTurnId,
    requestedRunId: request.headers.get(RUN_HEADER) ?? undefined,
    startIndex: query.success ? query.data.startIndex : 0,
  })
  if (binding.kind === "idle") return new Response(null, { status: 204, headers: NO_STORE })
  if (binding.kind === "reset") {
    return new Response(null, { status: 205, headers: { ...NO_STORE, "x-chat-stream": "reset", "x-chat-active-run-id": binding.activeRunId } })
  }
  return streamResponse(row.id, binding.runId, binding.turnId, binding.uiStartIndex)
})

// 1. Mark stop_requested_at (a turn whose first step has not run yet sees it, and the turn guard
//    refuses every later write). 2. Resume the stop hook: the workflow aborts the model, saves the
//    partial reply and releases the lock. 3. After 15 s, if that turn still holds the lock, cancel
//    the run and release only on a confirmed terminal status.
const postStop = route<"chatId">(async (_request, { chatId }, s) => {
  const row = await loadChat(s, chatId)
  const pending = await s.chats.requestStop(row.id)
  if (!pending) return Response.json({ stopping: false })
  await stopHook.resume(stopTokenFor(pending.turnId), { reason: "person" }).catch(() => {
    // The hook is not registered yet, or the run already ended; the flag and the fallback cover both.
  })
  after(async () => {
    await sleep(CANCEL_FALLBACK_MS)
    const current = await s.chats.getChat(row.id)
    const runId = current?.activeRunId ?? pending.runId
    if (current?.activeTurnId !== pending.turnId || !runId) return
    await cancelRun(runId).catch((error: unknown) => console.error(`[chat ${row.id}] cancel failed`, error))
    const deadline = Date.now() + CANCEL_CONFIRM_MS
    while (Date.now() < deadline) {
      const state = await runState(runId)
      if (state.kind === "terminal" || state.kind === "missing") {
        const latest = await s.chats.getChat(row.id)
        if (latest?.activeTurnId === pending.turnId) await reconcileEndedTurn(s.chats, latest, pending.turnId, runId, state)
        return
      }
      await sleep(1_000)
    }
  })
  return Response.json({ stopping: true, turnId: pending.turnId }, { status: 202 })
})

/** The chat as the session needs it after a stream ends, on visibility change and on reconnect. */
export interface ChatSnapshotBody {
  chatId: string
  docId: string
  status: ChatRow["status"]
  activeRunId: string | null
  lastError: string | null
  messages: UIMessage[]
}

const getChat = route<"chatId">(async (_request, { chatId }, s) => {
  const row = await healChat(s.chats, await loadChat(s, chatId))
  const body: ChatSnapshotBody = {
    chatId: row.id,
    docId: row.docId,
    status: row.status,
    activeRunId: row.activeRunId,
    lastError: row.lastError,
    messages: row.messages,
  }
  return Response.json(body, { headers: NO_STORE })
})

const getDoc = route<"docId">(async (request, { docId }, s) => {
  const query = sinceSchema.parse(Object.fromEntries(new URL(request.url).searchParams))
  if (query.since !== undefined) {
    if (!(await s.docs.getDoc(docId))) throw new DocNotFoundError(docId)
    return Response.json({ entries: await s.docs.getOpsSince(docId, query.since) }, { headers: NO_STORE })
  }
  const doc = await s.docs.getDoc(docId)
  if (!doc) throw new DocNotFoundError(docId)
  return Response.json({ doc }, { headers: NO_STORE })
})

const postOps = route<"docId">(async (request, { docId }, s) => {
  const body = (await request.json().catch(() => null)) as Partial<Submission> | null
  // The actor is always the person here; whatever the body says is ignored.
  const submission = submissionSchema.parse({ ...body, actor: "human" }) as Submission
  const result = await s.docs.submitOps(docId, submission)
  return Response.json(result, { headers: NO_STORE })
})

const ACCEPTED_MEDIA = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/

const postFile = route(async (request, _params, s) => {
  const form = await request.formData().catch(() => null)
  const file = form?.get("file")
  const chatId = form?.get("chatId")
  if (!(file instanceof File) || typeof chatId !== "string") throw new RouteError("bad_request:file", 400, "Send a file and a chatId as form data.")
  if (!ACCEPTED_MEDIA.test(file.type)) throw new RouteError("bad_request:file", 415, "Attach a PDF or an image (PNG, JPEG, GIF or WebP).")
  if (file.size > MAX_FILE_BYTES) throw new RouteError("bad_request:file", 413, "Attachments can be at most 10 MB.")
  await loadChat(s, chatId)
  const stored = await s.chats.addFile({
    chatId,
    name: file.name.slice(0, 200) || "attachment",
    mediaType: file.type,
    bytes: new Uint8Array(await file.arrayBuffer()),
  })
  return Response.json({ fileId: stored.id, url: fileUrl(stored.id) }, { status: 201 })
})

const getFile = route<"fileId">(async (_request, { fileId }, s) => {
  const file = await s.chats.getFile(fileId)
  if (!file) throw new RouteError("not_found:file", 404, "This file does not exist.")
  return new Response(file.bytes.slice(), {
    headers: {
      "content-type": file.mediaType,
      "content-length": String(file.bytes.byteLength),
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  })
})

/** A new workspace: one document and its one chat. */
export async function createWorkspaceIn(s: Stores, title = ""): Promise<{ docId: string; chatId: string }> {
  const doc = await s.docs.createDoc({ title })
  const chat = await s.chats.createChat({ docId: doc.id })
  return { docId: doc.id, chatId: chat.id }
}

const workspaceSchema = z.object({ title: z.string().max(200).optional() })

const postWorkspace = route(async (request, _params, s) => {
  const input = workspaceSchema.parse((await request.json().catch(() => null)) ?? {})
  return Response.json(await createWorkspaceIn(s, input.title), { status: 201 })
})

export const routes = {
  messages: { POST: postMessage },
  stream: { GET: getStream },
  stop: { POST: postStop },
  chat: { GET: getChat },
  doc: { GET: getDoc },
  ops: { POST: postOps },
  files: { POST: postFile, GET: getFile },
  workspaces: { POST: postWorkspace },
}
