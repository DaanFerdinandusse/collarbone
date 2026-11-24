import { describe, expect, test } from "vitest"

import { testRegistry } from "../doc/test-support/registry"
import type { Block } from "../doc/types"
import { agentWork, committedCalls } from "./agent-work"
import type { ChatMessage, ChatStatus } from "./types"

function agent(parts: unknown[]): ChatMessage {
  return { id: "a1", role: "assistant", parts: parts as ChatMessage["parts"] }
}

const write = (toolCallId: string, state: string, input: unknown) => ({ type: "tool-write_blocks", toolCallId, state, input })
const block = (id: string, type: string, data: unknown): Block => ({ id, type, data, v: 1, by: "agent" })
const work = (messages: ChatMessage[], { status = "streaming" as ChatStatus, committed = new Set<string>(), blocks = [] as Block[] } = {}) =>
  agentWork(messages, testRegistry, { status, committed, blocks })

describe("ghosts", () => {
  test("one ghost per streamed item, chained after the anchor, with deterministic ids", () => {
    const messages = [agent([write("c1", "input-streaming", { after: "b1", blocks: [{ type: "heading", text: "Day 1" }, { type: "paragraph", text: "Wal" }] })])]
    expect(work(messages).ghosts.map((g) => [g.id, g.type, g.after, g.complete])).toEqual([
      ["ghost-c1-0", "heading", "b1", true],
      ["ghost-c1-1", "paragraph", "ghost-c1-0", false],
    ])
  })

  test("streaming text shows as it arrives; a custom block shows a field once the next one has started", () => {
    const streaming = (item: unknown) => work([agent([write("c1", "input-streaming", { after: null, blocks: [item] })])]).ghosts[0]
    expect(streaming({ type: "paragraph", text: "Walk to the" }).data).toEqual({ text: [{ type: "text", text: "Walk to the", styles: {} }] })
    // "Hotel Alf" may still grow: it is held until `nights` starts.
    expect(streaming({ type: "stay", name: "Hotel Alf" }).data).toEqual({})
    expect(streaming({ type: "stay", name: "Hotel Alfama", nights: 3 }).data).toEqual({ name: "Hotel Alfama" })
    expect(streaming({ type: "stay", name: "Hotel Alfama", nights: 3 }).complete).toBe(false)
    const done = work([agent([write("c1", "input-available", { after: null, blocks: [{ type: "stay", name: "Hotel Alfama", nights: 3 }] })])]).ghosts[0]
    expect(done).toMatchObject({ data: { name: "Hotel Alfama", nights: 3 }, complete: true })
  })

  test("no ghost before the list starts (the anchor may be half streamed) and none for unknown types", () => {
    expect(work([agent([write("c1", "input-streaming", { after: "b" })])]).ghosts).toEqual([])
    const ghosts = work([agent([write("c1", "input-streaming", { after: "b1", blocks: [{ type: "hotel" }, { type: "divider" }] })])]).ghosts
    expect(ghosts.map((g) => [g.id, g.after])).toEqual([["ghost-c1-1", "b1"]])
  })

  test("ghosts end when the call's op lands, with its result, and when the chat stops running", () => {
    const messages = [agent([write("c1", "input-available", { after: null, blocks: [{ type: "divider" }] })])]
    expect(work(messages).ghosts).toHaveLength(1)
    expect(work(messages, { committed: committedCalls(["turn1:c1"]) }).ghosts).toEqual([])
    expect(work([agent([{ ...write("c1", "output-available", { after: null, blocks: [{ type: "divider" }] }), output: {} }])]).ghosts).toEqual([])
    for (const status of ["idle", "error"] as const) expect(work(messages, { status }).ghosts).toEqual([])
    expect(work(messages, { status: "offline" }).ghosts).toHaveLength(1)
  })

  test("a replayed call whose blocks are already in the document shows no ghost for them", () => {
    const blocks = [block("b1", "heading", { text: [{ type: "text", text: "Day 1", styles: {} }], level: 2 }), block("x", "divider", {})]
    const messages = [agent([write("c1", "input-available", { after: null, blocks: [{ type: "heading", text: "Day 1" }, { type: "divider" }, { type: "paragraph", text: "new" }] })])]
    expect(work(messages, { blocks }).ghosts.map((g) => [g.id, g.after])).toEqual([["ghost-c1-2", "x"]])
  })
})

describe("locks", () => {
  const call = (toolName: string, state: string, input: unknown) => ({ type: "dynamic-tool", toolName, toolCallId: `${toolName}-1`, state, input })
  const blocks = [block("abcdefabcdef", "paragraph", { text: [] }), block("other0000000", "divider", {})]

  test("a block is locked from the moment an update or remove names it until the call's result", () => {
    expect([...work([agent([call("update_block", "input-streaming", { id: "abcdef" })])], { blocks }).lockedIds]).toEqual([])
    expect([...work([agent([call("update_block", "input-streaming", { id: "abcdefabcdef" })])], { blocks }).lockedIds]).toEqual(["abcdefabcdef"])
    expect([...work([agent([call("remove_block", "input-available", { id: "other0000000" })])], { blocks }).lockedIds]).toEqual(["other0000000"])
    // Still locked after the op landed, until the result.
    expect([...work([agent([call("update_block", "input-available", { id: "abcdefabcdef" })])], { blocks, committed: committedCalls(["t:update_block-1"]) }).lockedIds]).toEqual(["abcdefabcdef"])
    expect([...work([agent([call("update_block", "output-available", { id: "abcdefabcdef" })])], { blocks }).lockedIds]).toEqual([])
  })
})

test("committedCalls reads the tool call id after the turn id, also when it holds a colon", () => {
  const calls = committedCalls(["turn1:call-1", "turn2:tool:7"])
  expect(calls.has("call-1")).toBe(true)
  expect(calls.has("tool:7")).toBe(true)
})
