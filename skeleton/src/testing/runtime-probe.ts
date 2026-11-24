// A live probe of the durable agent runtime over HTTP, against a real Next server running the app
// with AGENT_MODEL=mock:smoke (apps/travel/mock/smoke.ts). It starts and restarts the server itself.
//
//   pnpm --filter @collarbone/skeleton exec tsx src/testing/runtime-probe.ts            # next dev
//   pnpm --filter @collarbone/skeleton exec tsx src/testing/runtime-probe.ts --start    # next start (build first)
//   options: --app ../apps/travel  --port 3100  --only basic,cut,restart,stop,busy,conflict
//
// Each scenario prints PASS or FAIL lines; the exit code is the number of failures.

import { spawn, type ChildProcess } from "node:child_process"
import { randomUUID } from "node:crypto"
import { resolve } from "node:path"
import { parseArgs } from "node:util"

import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai"

import { jsonEqual } from "../doc/equal"
import { replay } from "../doc/replay"
import type { Applied, Doc } from "../doc/types"

const { values: args } = parseArgs({
  options: {
    app: { type: "string", default: resolve(import.meta.dirname, "../../../apps/travel") },
    port: { type: "string", default: "3100" },
    start: { type: "boolean", default: false },
    only: { type: "string" },
  },
})
const BASE = `http://localhost:${args.port}`
const SLOW_PARAGRAPHS = 7

let failures = 0
function check(name: string, ok: boolean, detail?: unknown): void {
  if (!ok) failures += 1
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : ` -- ${JSON.stringify(detail)}`}`)
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

// --- the server -------------------------------------------------------------------------------

let server: ChildProcess | undefined

async function startServer(): Promise<void> {
  const command = args.start ? ["next", "start", "-p", args.port] : ["next", "dev", "-p", args.port]
  server = spawn("npx", command, {
    cwd: args.app,
    env: { ...process.env, AGENT_MODEL: "mock:smoke" },
    detached: true,
    stdio: ["ignore", "ignore", "inherit"],
  })
  for (let i = 0; i < 120; i++) {
    const response = await fetch(`${BASE}/api/workspaces`, { method: "OPTIONS" }).catch(() => null)
    if (response) return
    await sleep(500)
  }
  throw new Error("The server did not come up.")
}

/**
 * Kills the whole server process group. SIGKILL, like a crash: a gracefully stopping Next server
 * keeps running its in-flight workflow steps, and two live processes on one PGlite folder diverge.
 */
async function stopServer(): Promise<void> {
  if (!server?.pid) return
  const exited = new Promise<void>((done) => server?.once("exit", () => done()))
  process.kill(-server.pid, "SIGKILL")
  await Promise.race([exited, sleep(10_000)])
  server = undefined
  await sleep(1_000)
}

// --- HTTP helpers -----------------------------------------------------------------------------

interface Workspace {
  docId: string
  chatId: string
}

async function createWorkspace(): Promise<Workspace> {
  const response = await fetch(`${BASE}/api/workspaces`, { method: "POST", body: JSON.stringify({ title: "Probe" }) })
  return (await response.json()) as Workspace
}

function sendMessage(chatId: string, text: string, turnId = randomUUID(), signal?: AbortSignal): Promise<Response> {
  return fetch(`${BASE}/api/chats/${chatId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: { id: randomUUID(), role: "user", parts: [{ type: "text", text }] }, turnId }),
    signal,
  })
}

function openStream(chatId: string, startIndex: number, runId?: string, signal?: AbortSignal): Promise<Response> {
  return fetch(`${BASE}/api/chats/${chatId}/stream?startIndex=${startIndex}`, {
    headers: runId ? { "x-chat-run-id": runId } : {},
    signal,
  })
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

async function messagesOf(chunks: UIMessageChunk[]): Promise<UIMessage | undefined> {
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

interface Snapshot {
  status: string
  activeRunId: string | null
  messages: UIMessage[]
}

async function snapshot(chatId: string): Promise<Snapshot> {
  return (await (await fetch(`${BASE}/api/chats/${chatId}`)).json()) as Snapshot
}

async function getDoc(docId: string): Promise<Doc> {
  return ((await (await fetch(`${BASE}/api/docs/${docId}`)).json()) as { doc: Doc }).doc
}

async function waitIdle(chatId: string, ms = 60_000): Promise<Snapshot> {
  const deadline = Date.now() + ms
  let last = await snapshot(chatId)
  while (last.activeRunId && Date.now() < deadline) {
    await sleep(500)
    last = await snapshot(chatId)
  }
  return last
}

async function turn(chatId: string, text: string): Promise<UIMessageChunk[]> {
  const chunks = await readChunks(await sendMessage(chatId, text))
  await waitIdle(chatId)
  return chunks
}

const assistantCount = (snap: Snapshot) => snap.messages.filter((m) => m.role === "assistant").length
const texts = (doc: Doc) => doc.blocks.map((block) => JSON.stringify(block.data))
const slowCount = (doc: Doc) => texts(doc).filter((text) => text.includes("Slow paragraph")).length

// --- scenarios --------------------------------------------------------------------------------

async function basic(): Promise<Workspace> {
  const ws = await createWorkspace()
  const chunks = await turn(ws.chatId, "Write the smoke test.")
  const message = await messagesOf(chunks)
  check("basic: stream ends with finish", chunks.at(-1)?.type === "finish")
  check("basic: tool input streams as deltas", chunks.some((c) => c.type === "tool-input-delta"))
  check("basic: one data-doc-op", docOps(chunks).length === 1, docOps(chunks))
  check("basic: the reply has text and a tool part", message?.parts.some((p) => p.type === "tool-write_blocks") === true)
  const doc = await getDoc(ws.docId)
  check("basic: two blocks in the document", doc.blocks.length === 2, doc.blocks)
  const snap = await snapshot(ws.chatId)
  check("basic: reply saved once, lock released", assistantCount(snap) === 1 && snap.activeRunId === null, snap)
  return ws
}

async function cutAndReattach(ws: Workspace): Promise<void> {
  const reference = new AbortController()
  const response = await sendMessage(ws.chatId, "Write slowly.")
  const runId = response.headers.get("x-workflow-run-id") ?? undefined
  // A second tab reads the whole turn from chunk 0: the reference.
  const full = openStream(ws.chatId, 0, runId, reference.signal).then((r) => readChunks(r))
  const prefix = await readChunks(response, (chunks) => docOps(chunks).length >= 2)
  await sleep(1_500)
  const rest = await readChunks(await openStream(ws.chatId, prefix.length, runId))
  const joined = [...prefix, ...rest]
  const whole = await full
  check("cut: the re-attached stream finishes", rest.at(-1)?.type === "finish")
  check("cut: prefix + resumed = full stream", JSON.stringify(joined) === JSON.stringify(whole), {
    joined: joined.length,
    whole: whole.length,
  })
  check(
    "cut: same UI message",
    JSON.stringify(await messagesOf(joined)) === JSON.stringify(await messagesOf(whole)),
  )
  const ops = docOps(joined)
  check("cut: every doc op exactly once", new Set(ops.map((op) => op.opId)).size === ops.length && ops.length === SLOW_PARAGRAPHS, ops.length)
  const doc = await getDoc(ws.docId)
  const start: Doc = { id: doc.id, title: doc.title, blocks: [], seq: 0 }
  const before = await fetch(`${BASE}/api/docs/${ws.docId}?since=0`).then((r) => r.json() as Promise<{ entries: Applied[] }>)
  const replayed = replay(replay(start, before.entries.filter((e) => e.seq < ops[0].seq)), [...ops, ...ops])
  check("cut: replaying the ops (twice) gives the document", jsonEqual(replayed.blocks, doc.blocks), { replayed: replayed.blocks.length, doc: doc.blocks.length })
  const snap = await waitIdle(ws.chatId)
  check("cut: reply saved once", assistantCount(snap) === 2, assistantCount(snap))
}

async function conflict(ws: Workspace): Promise<void> {
  const response = await sendMessage(ws.chatId, "Write the price, then change it.")
  let target: string | undefined
  let edited = false
  // The edit lands after the target is written and after the next model call started (its
  // prepareStep has run), so the note about it comes with the call that makes the update.
  const chunks = await readChunks(response, (seen) => {
    const first = docOps(seen)[0]
    const thinking = seen.some((c) => c.type === "text-end" && seen.some((d) => d.type === "text-delta" && d.id === c.id && d.delta.startsWith("Thinking")))
    if (!edited && first && thinking && first.ops[0]?.kind === "insert") {
      target = first.ops[0].block.id
      edited = true
      void fetch(`${BASE}/api/docs/${ws.docId}/ops`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          opId: randomUUID(),
          actor: "agent",
          ops: [{ kind: "update", id: target, data: { text: "Conflict target: the person set 520 EUR." } }],
        }),
      }).then((r) => check("conflict: the person's edit is accepted (actor forced to human)", r.ok))
    }
    return false
  })
  const message = await messagesOf(chunks)
  const update = message?.parts.find((p) => p.type === "tool-update_block") as
    | { input: { data: { text: string } }; output: { rejected: { reason: string; current?: { by: string; data: { text: unknown } } }[] } }
    | undefined
  check("conflict: the agent's update is rejected as a conflict", update?.output.rejected[0]?.reason === "conflict", update?.output)
  check(
    "conflict: the rejection carries the person's version",
    update?.output.rejected[0]?.current?.by === "human" && JSON.stringify(update.output.rejected[0].current.data).includes("520 EUR"),
  )
  check("conflict: the note reached the model's next step", update?.input.data.text.startsWith("Agent saw the note:") === true, update?.input)
  const doc = await getDoc(ws.docId)
  const block = doc.blocks.find((b) => b.id === target)
  check("conflict: the document keeps the person's text", block?.by === "human" && JSON.stringify(block.data).includes("520 EUR"), block)
  await waitIdle(ws.chatId)
}

async function stop(): Promise<void> {
  const ws = await createWorkspace()
  await turn(ws.chatId, "Warm up.")
  const response = await sendMessage(ws.chatId, "Write slowly.")
  const prefix = await readChunks(response, (chunks) => docOps(chunks).length >= 2)
  const stopped = await fetch(`${BASE}/api/chats/${ws.chatId}/stop`, { method: "POST" })
  check("stop: accepted", stopped.status === 202)
  const rest = await readChunks(await openStream(ws.chatId, prefix.length, response.headers.get("x-workflow-run-id") ?? undefined))
  check("stop: the stream ends", rest.at(-1)?.type === "finish" || rest.length === 0)
  const snap = await waitIdle(ws.chatId)
  const replies = snap.messages.filter((m) => m.role === "assistant")
  const last = replies.at(-1)
  check("stop: partial reply saved once", replies.length === 2 && (last?.metadata as { stopped?: boolean })?.stopped === true, last?.metadata)
  const doc = await getDoc(ws.docId)
  check("stop: no write after the stop", slowCount(doc) < SLOW_PARAGRAPHS && slowCount(doc) >= 2, slowCount(doc))
  await sleep(3_000)
  check("stop: nothing lands later", slowCount(await getDoc(ws.docId)) === slowCount(doc))
  const next = await sendMessage(ws.chatId, "Next message.")
  check("stop: the next message is accepted", next.ok, next.status)
  await readChunks(next)
  await waitIdle(ws.chatId)
}

async function busy(): Promise<void> {
  const ws = await createWorkspace()
  const turnId = randomUUID()
  const [a, b] = await Promise.all([sendMessage(ws.chatId, "One", turnId), sendMessage(ws.chatId, "Two")])
  const statuses = [a.status, b.status].sort()
  check("busy: one turn runs, the other gets 409", statuses[0] === 200 && statuses[1] === 409, statuses)
  const running = a.status === 200 ? a : b
  if (running === a) {
    const again = await sendMessage(ws.chatId, "One", turnId)
    check(
      "busy: the same turn id streams the same run",
      again.ok && again.headers.get("x-workflow-run-id") === a.headers.get("x-workflow-run-id"),
    )
    await readChunks(again)
  }
  await readChunks(running)
  await waitIdle(ws.chatId)
  if (running === a) {
    const replayed = await sendMessage(ws.chatId, "One", turnId)
    check("busy: a finished turn id replays the saved reply", replayed.headers.get("x-chat-turn") === "replay")
    await readChunks(replayed)
  }
  const snap = await snapshot(ws.chatId)
  check("busy: one user message and one reply", snap.messages.length === 2, snap.messages.length)
  check("busy: the idle listener answers 204", (await openStream(ws.chatId, 0)).status === 204)
}

async function restart(): Promise<void> {
  const ws = await createWorkspace()
  await turn(ws.chatId, "Warm up.")
  const response = await sendMessage(ws.chatId, "Write slowly.")
  await readChunks(response, (chunks) => docOps(chunks).length >= 2)
  await stopServer()
  await startServer()
  const snap = await snapshot(ws.chatId)
  check("restart: the turn is still active", snap.activeRunId !== null, snap.status)
  const chunks = await readChunks(await openStream(ws.chatId, 0))
  check("restart: the re-attached stream finishes", chunks.at(-1)?.type === "finish")
  const done = await waitIdle(ws.chatId, 90_000)
  const doc = await getDoc(ws.docId)
  check("restart: the run resumed and wrote everything once", slowCount(doc) === SLOW_PARAGRAPHS, { ...ws, done: done.status, blocks: texts(doc) })
  check("restart: reply saved once", assistantCount(done) === 2 && done.activeRunId === null, assistantCount(done))
  const reply = done.messages.at(-1)
  const writes = reply?.parts.filter((p) => p.type === "tool-write_blocks" && p.state === "output-available").length
  const said = reply?.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])) ?? []
  check("restart: the saved reply has each write and line once", writes === SLOW_PARAGRAPHS && new Set(said).size === said.length, { writes, said })
}

async function main(): Promise<void> {
  const only = args.only ? new Set(args.only.split(",")) : null
  const run = (name: string) => !only || only.has(name)
  await startServer()
  try {
    const ws = await basic()
    if (run("cut")) await cutAndReattach(ws)
    if (run("conflict")) {
      if (!run("cut")) await turn(ws.chatId, "Write slowly.")
      await conflict(ws)
    }
    if (run("busy")) await busy()
    if (run("stop")) await stop()
    if (run("restart")) await restart()
  } finally {
    await stopServer()
  }
  console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`)
  process.exitCode = failures
}

void main()
