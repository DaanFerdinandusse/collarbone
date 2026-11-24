import type { LanguageModelV4Prompt, LanguageModelV4StreamPart } from "@ai-sdk/provider"
import { describe, expect, test } from "vitest"

import { CHANGES_NOTE_TAG } from "../agent/prompt"
import type { Doc } from "../doc/types"
import { createMockModel, defineMockScript, locate, mockScript, modelCalls, type MockContext } from "./mock-model"

const user = (text: string): LanguageModelV4Prompt[number] => ({ role: "user", content: [{ type: "text", text }] })
const assistant: LanguageModelV4Prompt[number] = { role: "assistant", content: [{ type: "text", text: "ok" }] }
const note = user(`<${CHANGES_NOTE_TAG}>\nThe person changed the document since your last step:\n- changed: x\n</${CHANGES_NOTE_TAG}>`)

async function play(prompt: LanguageModelV4Prompt, doc: Doc | null = null): Promise<LanguageModelV4StreamPart[]> {
  const model = createMockModel(mockScript("unit")!, { loadDoc: async () => doc })
  const { stream } = await model.doStream({ prompt, providerOptions: { collarbone: { docId: "d1" } } })
  return drain(stream)
}

async function drain<T>(stream: ReadableStream<T>): Promise<T[]> {
  const parts: T[] = []
  const reader = stream.getReader()
  for (let next = await reader.read(); !next.done; next = await reader.read()) parts.push(next.value)
  return parts
}

defineMockScript("unit", [
  [
    { say: "Hi there.", chunkMs: 1 },
    { tool: "write_blocks", input: { after: null, blocks: [{ type: "paragraph", text: "One" }] }, chunkMs: 1 },
    { tool: "read_document", input: {}, chunkMs: 1 },
    { wait: 1 },
    {
      tool: "update_block",
      input: ({ outline, note: seen }: MockContext) => ({ id: outline[0]?.id, data: { type: "paragraph", text: seen ? "noted" : "none" } }),
      chunkMs: 1,
    },
    { say: "Done.", chunkMs: 1 },
  ],
], { byMessage: { "Test: hook": [{ say: "Hook turn.", chunkMs: 1 }] } })

describe("mock model", () => {
  test("a turn splits into model calls that end with their run of tool calls", () => {
    const calls = modelCalls(mockScript("unit")!.turns[0])
    expect(calls.map((call) => call.map((step) => Object.keys(step)[0]))).toEqual([
      ["say", "tool", "tool"],
      ["wait", "tool"],
      ["say"],
    ])
  })

  test("the prompt says which turn and call this is; a note belongs to the call after it", () => {
    expect(locate([user("a")])).toEqual({ turn: 0, call: 0, note: null, message: "a" })
    expect(locate([user("a"), assistant, user("b"), assistant, note])).toMatchObject({ turn: 1, call: 1 })
    expect(locate([user("a"), assistant, note]).note).toContain("changed: x")
    expect(locate([user("a"), assistant, note, assistant]).note).toBeNull()
  })

  test("text and tool input stream in small chunks, then the tool calls", async () => {
    const parts = await play([user("hello")])
    expect(parts[0]).toEqual({ type: "stream-start", warnings: [] })
    expect(parts.filter((p) => p.type === "text-delta").map((p) => (p as { delta: string }).delta).join("")).toBe("Hi there.")
    const deltas = parts.filter((p) => p.type === "tool-input-delta" && p.id === "mock_0_0_0")
    expect(deltas.length).toBeGreaterThan(1)
    expect(JSON.parse(deltas.map((p) => (p as { delta: string }).delta).join(""))).toEqual({ after: null, blocks: [{ type: "paragraph", text: "One" }] })
    expect(parts.filter((p) => p.type === "tool-call").map((p) => (p as { toolName: string }).toolName)).toEqual(["write_blocks", "read_document"])
    expect(parts.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "tool-calls" } })
  })

  test("input functions see the current outline and the note", async () => {
    const doc: Doc = { id: "d1", title: "", seq: 1, blocks: [{ id: "b1", type: "paragraph", data: { text: [] }, v: 1, by: "human" }] }
    const parts = await play([user("hello"), assistant, note], doc)
    const call = parts.find((p) => p.type === "tool-call") as { input: string }
    expect(JSON.parse(call.input)).toEqual({ id: "b1", data: { type: "paragraph", text: "noted" } })
    const last = await play([user("hello"), assistant, assistant])
    expect(last.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "stop" } })
  })

  test("a message named in byMessage plays its own turn, at any position", async () => {
    const said = (parts: LanguageModelV4StreamPart[]) => parts.filter((p) => p.type === "text-delta").map((p) => (p as { delta: string }).delta).join("")
    expect(said(await play([user("Test: hook")]))).toBe("Hook turn.")
    expect(said(await play([user("hello"), assistant, user(" Test: hook ")]))).toBe("Hook turn.")
    expect(said(await play([user("hello")]))).toBe("Hi there.")
  })

  test("a message past the script gets a plain line, and an abort ends the stream", async () => {
    const parts = await play([user("a"), assistant, user("b")])
    expect(parts.filter((p) => p.type === "text-delta").map((p) => (p as { delta: string }).delta).join("")).toContain("has no reply for message 2")
    const controller = new AbortController()
    const model = createMockModel(mockScript("unit")!, { loadDoc: async () => null })
    const { stream } = await model.doStream({ prompt: [user("a")], abortSignal: controller.signal })
    controller.abort(new Error("stopped"))
    await expect(drain(stream)).rejects.toThrow("stopped")
  })
})
