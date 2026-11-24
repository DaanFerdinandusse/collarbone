import type { UIMessageChunk } from "ai"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

import { createChatStore } from "../db/chat-store"
import { createPgliteDb, type PgliteDb } from "../db/client"
import { createDocStore } from "../db/store"
import { testRegistry } from "../doc/test-support/registry"
import { defineMockScript } from "../testing/mock-model"
import type { Stores } from "./server-context"

// The routes against in-memory PGlite; start() and the Workflow world are stubbed (the live
// behaviour is proven by src/testing/runtime-probe.ts against a real server).
const runs = vi.hoisted(() => ({ started: [] as unknown[][], status: "running" }))
vi.mock("workflow/api", () => ({
  start: vi.fn(async (_workflow: unknown, args: unknown[]) => {
    runs.started.push(args)
    return { runId: `wrun_${runs.started.length}` }
  }),
  getRun: () => ({
    status: Promise.resolve(runs.status),
    getReadable: () => new ReadableStream({ start: (controller) => controller.close() }),
    cancel: async () => {},
  }),
}))
vi.mock("next/server", () => ({ after: (task: unknown) => task }))

const { routes } = await import("./routes")

let db: PgliteDb
let stores: Stores

beforeAll(async () => {
  db = await createPgliteDb()
  const app = { name: "Test", agent: { role: "r", instructions: "i" }, blocks: [], registry: testRegistry }
  stores = { app, db, docs: createDocStore({ db, registry: testRegistry }), chats: createChatStore({ db }) }
  ;(globalThis as Record<symbol, unknown>)[Symbol.for("collarbone.stores")] = Promise.resolve(stores)
  defineMockScript("routes-test", [[{ say: "Hi." }]])
})

afterAll(async () => {
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("collarbone.stores")]
  await db.$client.close()
})

beforeEach(() => {
  vi.stubEnv("AGENT_MODEL", "mock:routes-test")
  vi.stubEnv("ANTHROPIC_API_KEY", "")
})

const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) })

async function workspace() {
  const response = await routes.workspaces.POST(new Request("http://x/api/workspaces", { method: "POST", body: "{}" }), params({}))
  return (await response.json()) as { docId: string; chatId: string }
}

function prompt(chatId: string, turnId: string = crypto.randomUUID(), text = "Hello") {
  const body = { message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] }, turnId }
  return routes.messages.POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), params({ chatId }))
}

async function chunksOf(response: Response): Promise<UIMessageChunk[]> {
  const text = await response.text()
  return text
    .split("\n\n")
    .map((event) => event.replace(/^data: /, ""))
    .filter((data) => data && data !== "[DONE]")
    .map((data) => JSON.parse(data) as UIMessageChunk)
}

describe("routes", () => {
  test("with no key and no mock the prompt gets a clear 503, and nothing is locked", async () => {
    vi.stubEnv("AGENT_MODEL", "")
    const { chatId } = await workspace()
    const response = await prompt(chatId)
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ error: "unavailable:model", message: expect.stringContaining("ANTHROPIC_API_KEY") })
    expect((await stores.chats.getChat(chatId))?.activeTurnId).toBeNull()
  })

  test("one turn at a time: a second prompt gets 409, the same turn id streams the same run", async () => {
    const { chatId } = await workspace()
    const turnId = crypto.randomUUID()
    const first = await prompt(chatId, turnId)
    expect(first.status).toBe(200)
    const runId = first.headers.get("x-workflow-run-id")
    expect(runs.started.at(-1)).toEqual([{ chatId, turnId }])
    const second = await prompt(chatId)
    expect(second.status).toBe(409)
    expect(await second.json()).toMatchObject({ error: "conflict:chat" })
    const again = await prompt(chatId, turnId)
    expect(again.headers.get("x-workflow-run-id")).toBe(runId)
    const chat = await stores.chats.getChat(chatId)
    expect(chat?.messages).toHaveLength(1)
    expect(chat?.activeRunId).toBe(runId)
  })

  test("a finished turn id replays its saved reply and starts nothing", async () => {
    const { chatId } = await workspace()
    const turnId = crypto.randomUUID()
    await prompt(chatId, turnId)
    const reply = { id: `a-${turnId}`, role: "assistant" as const, parts: [{ type: "text" as const, text: "Saved." }] }
    await stores.chats.saveTurnMessage(chatId, turnId, reply)
    await stores.chats.releaseTurn(chatId, turnId, { status: "idle" })
    const before = runs.started.length
    const replay = await prompt(chatId, turnId)
    expect(replay.headers.get("x-chat-turn")).toBe("replay")
    const chunks = await chunksOf(replay)
    expect(chunks.find((c) => c.type === "text-delta")).toMatchObject({ delta: "Saved." })
    expect(runs.started.length).toBe(before)
  })

  test("the listener answers 204 when idle and 205 when the client reads another run", async () => {
    const { chatId } = await workspace()
    const stream = (headers: Record<string, string> = {}) =>
      routes.stream.GET(new Request("http://x/api/chats/c/stream?startIndex=3", { headers }), params({ chatId }))
    expect((await stream()).status).toBe(204)
    await prompt(chatId)
    expect((await stream({ "x-chat-run-id": "wrun_other" })).status).toBe(205)
    const live = await stream()
    expect(live.status).toBe(200)
    // The stubbed run's stream is empty: start, start-step, finish-step, finish; three are skipped.
    expect(await chunksOf(live)).toEqual([{ type: "finish" }])
  })

  test("stop marks the turn; an idle chat says so", async () => {
    const { chatId } = await workspace()
    const idle = await routes.stop.POST(new Request("http://x", { method: "POST" }), params({ chatId }))
    expect(await idle.json()).toEqual({ stopping: false })
    await prompt(chatId)
    const stop = await routes.stop.POST(new Request("http://x", { method: "POST" }), params({ chatId }))
    expect(stop.status).toBe(202)
    expect((await stores.chats.getChat(chatId))?.stopRequestedAt).not.toBeNull()
  })

  test("human ops: the actor is the person, bad bodies are 400, unknown documents 404", async () => {
    const { docId } = await workspace()
    const post = (body: unknown, id = docId) =>
      routes.ops.POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), params({ docId: id }))
    const ok = await post({ opId: "h1", actor: "agent", ops: [{ kind: "insert", block: { id: "b1", type: "paragraph", data: { text: "Hi" } }, after: null }] })
    expect(ok.status).toBe(200)
    expect((await ok.json()).applied).toMatchObject({ seq: 1, actor: "human" })
    expect((await post({ ops: "nope" })).status).toBe(400)
    expect((await post({ opId: "h2", ops: [] }, "missing")).status).toBe(404)
    const since = await routes.doc.GET(new Request(`http://x/api/docs/${docId}?since=0`), params({ docId }))
    expect((await since.json()).entries).toHaveLength(1)
    const whole = await routes.doc.GET(new Request(`http://x/api/docs/${docId}`), params({ docId }))
    expect((await whole.json()).doc.blocks).toHaveLength(1)
  })

  test("files: PDF or image up to 10 MB, served back as stored, attached to the user message", async () => {
    const { chatId } = await workspace()
    const upload = (file: File) => {
      const form = new FormData()
      form.append("file", file)
      form.append("chatId", chatId)
      return routes.files.POST(new Request("http://x", { method: "POST", body: form }), params({}))
    }
    expect((await upload(new File(["x"], "a.txt", { type: "text/plain" }))).status).toBe(415)
    expect((await upload(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf", { type: "application/pdf" }))).status).toBe(413)
    const stored = await upload(new File(["%PDF-1.7"], "quote.pdf", { type: "application/pdf" }))
    expect(stored.status).toBe(201)
    const { fileId } = (await stored.json()) as { fileId: string }
    const served = await routes.files.GET(new Request("http://x"), params({ fileId }))
    expect(served.headers.get("content-type")).toBe("application/pdf")
    expect(await served.text()).toBe("%PDF-1.7")

    const turnId = crypto.randomUUID()
    const body = { message: { id: "u-file", role: "user", parts: [{ type: "text", text: "Use this." }] }, turnId, fileIds: [fileId] }
    await routes.messages.POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), params({ chatId }))
    const [message] = (await stores.chats.getChat(chatId))!.messages
    expect(message.parts[0]).toEqual({ type: "file", mediaType: "application/pdf", url: `/api/files/${fileId}`, filename: "quote.pdf" })
    expect(message.metadata).toMatchObject({ turnId, fileIds: [fileId] })
  })
})
