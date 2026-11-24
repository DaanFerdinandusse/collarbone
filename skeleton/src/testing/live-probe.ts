// A live probe with a REAL model, over HTTP, against an app that is already running with a provider
// configured (not a mock script). It checks what a scripted model cannot: that a real agent can use
// the document tools as they are described to it, and that the runtime's promises hold at a real
// model's pace. Every turn costs model usage.
//
//   pnpm dev:travel                                         # in another terminal, no AGENT_MODEL=mock
//   pnpm test:live                                          # all scenarios
//   pnpm test:live --only write,question --base http://localhost:3100
//
// Scenarios: write, revise, person (the person's edit reaches the agent), overwrite (the person's
// edit survives the agent rewriting that block), question (a reply that leaves the document alone),
// reload (cut the stream and re-attach), stop.
// Each prints PASS or FAIL lines; the exit code is the number of failures.

import { randomUUID } from "node:crypto"
import { parseArgs } from "node:util"

import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai"

import { jsonEqual } from "../doc/equal"
import { replay } from "../doc/replay"
import type { Applied, Doc } from "../doc/types"

const { values: args } = parseArgs({
  options: {
    base: { type: "string", default: "http://localhost:3100" },
    only: { type: "string" },
    "turn-minutes": { type: "string", default: "6" },
  },
})
const BASE = args.base
const TURN_MS = Number(args["turn-minutes"]) * 60_000

let failures = 0
function check(name: string, ok: boolean, detail?: unknown): void {
  if (!ok) failures += 1
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : ` -- ${JSON.stringify(detail)?.slice(0, 600)}`}`)
}
const note = (text: string) => console.log(`     ${text}`)
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

interface Workspace {
  docId: string
  chatId: string
}
interface Snapshot {
  status: string
  activeRunId: string | null
  lastError: string | null
  messages: UIMessage[]
}
type ToolPart = { type: string; state: string; toolCallId: string; errorText?: string; output?: { accepted?: unknown[]; rejected?: { reason: string }[] } }

async function createWorkspace(title: string): Promise<Workspace> {
  const response = await fetch(`${BASE}/api/workspaces`, { method: "POST", body: JSON.stringify({ title }) })
  if (!response.ok) throw new Error(`Could not create a workspace (${response.status}). Is the app running at ${BASE}?`)
  return (await response.json()) as Workspace
}

function sendMessage(chatId: string, text: string): Promise<Response> {
  return fetch(`${BASE}/api/chats/${chatId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: { id: randomUUID(), role: "user", parts: [{ type: "text", text }] }, turnId: randomUUID() }),
  })
}

function openStream(chatId: string, startIndex: number, runId?: string): Promise<Response> {
  return fetch(`${BASE}/api/chats/${chatId}/stream?startIndex=${startIndex}`, { headers: runId ? { "x-chat-run-id": runId } : {} })
}

/** Reads UI chunks from an SSE response; `until` may stop early (the connection is then cut). */
async function readChunks(response: Response, until?: (chunks: UIMessageChunk[]) => boolean): Promise<UIMessageChunk[]> {
  const chunks: UIMessageChunk[] = []
  if (!response.body) return chunks
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      let end: number
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const event = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const data = event.replace(/^data: /, "")
        if (data && data !== "[DONE]") chunks.push(JSON.parse(data) as UIMessageChunk)
        if (until?.(chunks)) return chunks
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return chunks
}

async function messageOf(chunks: UIMessageChunk[]): Promise<UIMessage | undefined> {
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  let last: UIMessage | undefined
  for await (const message of readUIMessageStream({ stream })) last = message
  return last
}

const docOps = (chunks: UIMessageChunk[]): Applied[] =>
  chunks.flatMap((chunk) => (chunk.type === "data-doc-op" ? [(chunk as { data: Applied }).data] : []))

async function snapshot(chatId: string): Promise<Snapshot> {
  return (await (await fetch(`${BASE}/api/chats/${chatId}`)).json()) as Snapshot
}

async function getDoc(docId: string): Promise<Doc> {
  return ((await (await fetch(`${BASE}/api/docs/${docId}`)).json()) as { doc: Doc }).doc
}

async function entriesSince(docId: string, seq: number): Promise<Applied[]> {
  return ((await (await fetch(`${BASE}/api/docs/${docId}?since=${seq}`)).json()) as { entries: Applied[] }).entries
}

async function waitIdle(chatId: string, ms = TURN_MS): Promise<Snapshot> {
  const deadline = Date.now() + ms
  let last = await snapshot(chatId)
  while (last.activeRunId && Date.now() < deadline) {
    await sleep(1_000)
    last = await snapshot(chatId)
  }
  return last
}

const toolParts = (message: UIMessage | undefined): ToolPart[] =>
  (message?.parts ?? []).filter((part) => part.type.startsWith("tool-")) as unknown as ToolPart[]
const replyText = (message: UIMessage | undefined) =>
  (message?.parts ?? []).flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n")
const lastReply = (snap: Snapshot) => snap.messages.filter((m) => m.role === "assistant").at(-1)
const count = (doc: Doc, type: string) => doc.blocks.filter((block) => block.type === type).length

interface TurnResult {
  chunks: UIMessageChunk[]
  snap: Snapshot
  reply: UIMessage | undefined
  seconds: number
}

/** One whole turn, followed to the end. Reports the things every turn must satisfy. */
async function turn(label: string, ws: Workspace, text: string): Promise<TurnResult> {
  const started = Date.now()
  const response = await sendMessage(ws.chatId, text)
  check(`${label}: the message is accepted`, response.ok, response.ok ? undefined : await response.clone().text())
  const chunks = response.ok ? await readChunks(response) : []
  const snap = await waitIdle(ws.chatId)
  const seconds = Math.round((Date.now() - started) / 1000)
  const reply = lastReply(snap)
  check(`${label}: the turn ends idle with no error`, snap.status === "idle" && !snap.activeRunId && !snap.lastError, {
    status: snap.status,
    lastError: snap.lastError,
  })
  const tools = toolParts(reply)
  const errored = tools.filter((part) => part.state === "output-error")
  const unfinished = tools.filter((part) => part.state !== "output-available" && part.state !== "output-error")
  check(`${label}: every tool call finished`, unfinished.length === 0, unfinished.map((part) => `${part.type}:${part.state}`))
  // A refused call is allowed (the agent is told why and may try again), but it is worth seeing.
  note(`${seconds} s, ${tools.length} tool calls, ${errored.length} refused${errored.length ? `: ${errored.map((p) => p.errorText?.slice(0, 160)).join(" | ")}` : ""}`)
  const seqs = docOps(chunks).map((entry) => entry.seq)
  check(`${label}: the stream's document operations come in order, each once`, seqs.every((seq, i) => i === 0 || seq === seqs[i - 1]! + 1), seqs)
  return { chunks, snap, reply, seconds }
}

async function replayMatches(label: string, docId: string): Promise<void> {
  const doc = await getDoc(docId)
  const entries = await entriesSince(docId, 0)
  const rebuilt = replay({ id: doc.id, title: "", blocks: [], seq: 0 }, entries)
  check(`${label}: replaying the log gives the stored document`, jsonEqual(rebuilt.blocks, doc.blocks) && rebuilt.seq === doc.seq, {
    stored: doc.blocks.length,
    replayed: rebuilt.blocks.length,
  })
}

// --- scenarios --------------------------------------------------------------------------------

const BRIEF = "Plan three slow days in Porto for Anna and Tom, 14 to 16 May, about 1,500 euros for two. Keep it compact."

async function write(): Promise<Workspace> {
  const ws = await createWorkspace("Live: write")
  await turn("write", ws, BRIEF)
  const doc = await getDoc(ws.docId)
  note(`document: ${doc.blocks.length} blocks (${[...new Set(doc.blocks.map((b) => b.type))].join(", ")})`)
  check("write: the document has a real itinerary", doc.blocks.length >= 8 && count(doc, "dayHeader") >= 3, doc.blocks.length)
  check("write: it uses the app's own blocks, not only text", doc.blocks.some((b) => !["paragraph", "heading", "bullet", "numbered", "quote", "divider"].includes(b.type)))
  check("write: every block was written by the agent", doc.blocks.every((b) => b.by === "agent"))
  await replayMatches("write", ws.docId)
  return ws
}

async function revise(ws: Workspace): Promise<void> {
  const before = await getDoc(ws.docId)
  const { reply } = await turn("revise", ws, "Make day 2 lighter: remove one activity from day 2 and rewrite that day's summary to say it is a slower day.")
  const after = await getDoc(ws.docId)
  const tools = toolParts(reply)
  const changed = tools.filter((part) => /update_block|remove_block/.test(part.type) && (part.output?.accepted?.length ?? 0) > 0)
  check("revise: the agent changed existing blocks (update or remove), not only added new ones", changed.length > 0, tools.map((p) => p.type))
  check("revise: the document differs", !jsonEqual(before.blocks, after.blocks))
  check("revise: the other days are untouched", count(after, "dayHeader") === count(before, "dayHeader"), { before: count(before, "dayHeader"), after: count(after, "dayHeader") })
  await replayMatches("revise", ws.docId)
}

async function person(ws: Workspace): Promise<void> {
  const doc = await getDoc(ws.docId)
  const target = doc.blocks.find((block) => block.type === "paragraph")
  if (!target) return check("person: the document has a paragraph to edit", false)
  const marker = "Quinta-7Q"
  const edit = await fetch(`${BASE}/api/docs/${ws.docId}/ops`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ opId: randomUUID(), actor: "human", ops: [{ kind: "update", id: target.id, data: { text: `Anna asked for a table at ${marker} on the first evening.` } }] }),
  })
  check("person: the person's edit is accepted", edit.ok, edit.status)
  const { reply } = await turn("person", ws, "I changed one paragraph myself. Which restaurant or place did I add to it? Answer in one sentence, change nothing.")
  check("person: the agent's answer has the person's text", replyText(reply).includes(marker), replyText(reply).slice(0, 300))
  const now = (await getDoc(ws.docId)).blocks.find((block) => block.id === target.id)
  check("person: the person's paragraph is still theirs", now?.by === "human" && JSON.stringify(now.data).includes(marker), now)
}

/** The person edits a block while the agent rewrites the document; the agent re-reads and writes over it. */
async function overwrite(ws: Workspace): Promise<void> {
  const before = await getDoc(ws.docId)
  const target = before.blocks.filter((block) => block.type === "activity").at(-1)
  if (!target) return check("overwrite: the document has an activity to edit", false)
  const data = target.data as Record<string, unknown>
  const marker = "Zimbro-4K"
  const title = `${String(data.title)} (${marker})`
  const response = await sendMessage(ws.chatId, "Rewrite the description of every activity as one short sentence.")
  check("overwrite: the message is accepted", response.ok, response.status)
  let edited = false
  // The edit lands after the agent's first change, so the agent has already read the old version.
  await readChunks(response, (seen) => {
    if (!edited && docOps(seen).some((entry) => entry.ops.length > 0)) {
      edited = true
      void fetch(`${BASE}/api/docs/${ws.docId}/ops`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ opId: randomUUID(), actor: "human", ops: [{ kind: "update", id: target.id, data: { ...data, title } }] }),
      }).then((r) => check("overwrite: the person's edit is accepted mid-run", r.ok, r.status))
    }
    return false
  })
  const snap = await waitIdle(ws.chatId)
  check("overwrite: the turn ends idle with no error", snap.status === "idle" && !snap.lastError, snap.lastError)
  check("overwrite: the person's edit landed during the run", edited)
  const now = (await getDoc(ws.docId)).blocks.find((block) => block.id === target.id)
  const nowData = (now?.data ?? {}) as Record<string, unknown>
  check("overwrite: the title the person typed is still there", nowData.title === title, nowData.title)
  note(`description ${jsonEqual(nowData.description, data.description) ? "left as it was" : "rewritten by the agent"}; block is now by ${now?.by}`)
  const tools = toolParts(lastReply(snap)) as (ToolPart & { input?: { id?: string }; output?: { kept?: { fields: string[] } } })[]
  const onTarget = tools.filter((part) => part.input?.id === target.id)
  note(`agent calls on that block: ${onTarget.map((part) => `${part.type.replace("tool-", "")}${part.output?.kept ? ` kept ${part.output.kept.fields.join(",")}` : ""}${part.output?.rejected?.length ? ` rejected ${part.output.rejected.map((r) => r.reason).join(",")}` : ""}`).join("; ") || "none"}`)
}

async function question(ws: Workspace): Promise<void> {
  const before = await getDoc(ws.docId)
  const { reply } = await turn("question", ws, "Should they take the train or a taxi from the airport into Porto? Answer in the chat only; do not change the document.")
  const after = await getDoc(ws.docId)
  check("question: the reply has text", replyText(reply).trim().length > 20, replyText(reply))
  check("question: the document is unchanged", jsonEqual(before.blocks, after.blocks))
}

async function reload(): Promise<void> {
  const ws = await createWorkspace("Live: reload")
  const response = await sendMessage(ws.chatId, BRIEF)
  const runId = response.headers.get("x-workflow-run-id") ?? undefined
  const prefix = await readChunks(response, (chunks) => docOps(chunks).length >= 1)
  check("reload: the stream was cut after the first write", docOps(prefix).length >= 1)
  // Re-attach from the start, like a page reload does.
  const full = await readChunks(await openStream(ws.chatId, 0, runId))
  const snap = await waitIdle(ws.chatId)
  check("reload: the turn still ends idle with no error", snap.status === "idle" && !snap.lastError, snap.lastError)
  const seqs = docOps(full).map((entry) => entry.seq)
  check("reload: the replayed stream has every operation once, in order", seqs.length > 0 && seqs.every((seq, i) => seq === i + 1), seqs)
  const rebuilt = await messageOf(full)
  const saved = lastReply(snap)
  check("reload: the replayed reply matches the saved one", replyText(rebuilt) === replyText(saved) && toolParts(rebuilt).length === toolParts(saved).length, {
    replayed: toolParts(rebuilt).length,
    saved: toolParts(saved).length,
  })
  check("reload: one reply is saved", snap.messages.filter((m) => m.role === "assistant").length === 1)
  await replayMatches("reload", ws.docId)
}

async function stop(): Promise<void> {
  const ws = await createWorkspace("Live: stop")
  const response = await sendMessage(ws.chatId, "Plan seven days from Lisbon to Porto for two, in full detail.")
  await readChunks(response, (chunks) => docOps(chunks).length >= 1)
  const stopped = await fetch(`${BASE}/api/chats/${ws.chatId}/stop`, { method: "POST" })
  check("stop: accepted", stopped.status === 202, stopped.status)
  const snap = await waitIdle(ws.chatId, 60_000)
  check("stop: the turn is idle within a minute", snap.status === "idle" && !snap.activeRunId, snap.status)
  const reply = lastReply(snap)
  check("stop: the partial reply is saved and marked stopped", (reply?.metadata as { stopped?: boolean } | undefined)?.stopped === true, reply?.metadata)
  const doc = await getDoc(ws.docId)
  check("stop: what was written before the stop is kept", doc.blocks.length >= 1, doc.blocks.length)
  await sleep(5_000)
  check("stop: nothing lands after the stop", (await getDoc(ws.docId)).seq === doc.seq)
  const next = await turn("stop, then the next message", ws, "Say in one sentence what is in the document so far. Change nothing.")
  check("stop: the next turn answers", replyText(next.reply).trim().length > 0)
}

async function main(): Promise<void> {
  const only = args.only?.split(",")
  const want = (name: string) => !only || only.includes(name)
  let ws: Workspace | undefined
  if (want("write") || want("revise") || want("person") || want("overwrite") || want("question")) ws = await write()
  if (ws && want("revise")) await revise(ws)
  if (ws && want("person")) await person(ws)
  if (ws && want("overwrite")) await overwrite(ws)
  if (ws && want("question")) await question(ws)
  if (want("reload")) await reload()
  if (want("stop")) await stop()
  console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`)
  process.exit(failures)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
