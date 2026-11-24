import { describe, expect, it } from "vitest"
import type { ChatMessage } from "../../client/types"
import { groupTranscript, isWaiting, toolCallOf } from "./transcript"

function user(id: string, text: string, files: { url: string; mediaType: string; filename?: string }[] = []): ChatMessage {
  return {
    id,
    role: "user",
    parts: [...files.map((f) => ({ type: "file" as const, ...f })), { type: "text" as const, text }],
  }
}

function agent(id: string, parts: ChatMessage["parts"]): ChatMessage {
  return { id, role: "assistant", parts }
}

const writing = {
  type: "tool-write_blocks",
  toolCallId: "call-1",
  state: "input-streaming",
  input: { after: null, blocks: [{ type: "stay" }] },
} as ChatMessage["parts"][number]

describe("groupTranscript", () => {
  it("keeps user rows with their text and attachments", () => {
    const items = groupTranscript(
      [user("u1", "Plan Lisbon", [{ url: "/api/files/f1", mediaType: "application/pdf", filename: "brief.pdf" }])],
      "idle",
    )
    expect(items).toEqual([
      {
        kind: "user",
        key: "u1",
        text: "Plan Lisbon",
        attachments: [{ url: "/api/files/f1", mediaType: "application/pdf", name: "brief.pdf" }],
      },
    ])
  })

  it("names an unnamed attachment by its kind", () => {
    const [item] = groupTranscript([user("u1", "", [{ url: "data:x", mediaType: "image/png" }])], "idle")
    expect(item.kind === "user" && item.attachments[0].name).toBe("Image")
  })

  it("merges consecutive assistant messages into one turn, parts in order", () => {
    const items = groupTranscript(
      [
        user("u1", "Go"),
        agent("a1", [{ type: "step-start" }, { type: "text", text: "Placing the stay.", state: "done" }]),
        agent("a2", [writing, { type: "text", text: "Done.", state: "done" }]),
        user("u2", "Thanks"),
      ],
      "idle",
    )
    expect(items.map((i) => i.kind)).toEqual(["user", "agent", "user"])
    const turn = items[1]
    expect(turn.kind === "agent" && turn.parts.map((p) => p.kind)).toEqual(["text", "tool", "text"])
  })

  it("keys tool parts by call id so a row survives the message being saved", () => {
    const live = groupTranscript([agent("tmp", [writing])], "streaming")
    const saved = groupTranscript([agent("final-id", [{ type: "text", text: "Hi" }, writing])], "idle")
    const liveTool = live[0].kind === "agent" ? live[0].parts[0].key : ""
    const savedTool = saved[0].kind === "agent" ? saved[0].parts[1].key : ""
    expect(liveTool).toBe("tool:call-1")
    expect(savedTool).toBe(liveTool)
  })

  it("drops empty text, data and reasoning parts", () => {
    const items = groupTranscript(
      [
        agent("a1", [
          { type: "text", text: "  " },
          { type: "reasoning", text: "hmm" },
          { type: "data-doc-op", id: "op1", data: {} },
        ]),
      ],
      "idle",
    )
    expect(items).toEqual([])
  })

  it("marks the last turn live while the session works, and keeps an empty live turn", () => {
    const items = groupTranscript([user("u1", "Go"), agent("a1", [])], "streaming")
    expect(items[1]).toMatchObject({ kind: "agent", live: true, parts: [] })
    expect(groupTranscript([user("u1", "Go"), agent("a1", [])], "idle")).toHaveLength(1)
  })
})

describe("toolCallOf", () => {
  it("reads static and dynamic tool parts alike", () => {
    expect(toolCallOf(writing)).toMatchObject({ toolName: "write_blocks", toolCallId: "call-1", state: "input-streaming" })
    const dynamic = {
      type: "dynamic-tool",
      toolName: "update_block",
      toolCallId: "c2",
      state: "output-error",
      input: {},
      errorText: "nope",
    } as ChatMessage["parts"][number]
    expect(toolCallOf(dynamic)).toMatchObject({ toolName: "update_block", state: "output-error", errorText: "nope" })
    expect(toolCallOf({ type: "text", text: "x" })).toBeNull()
  })
})

describe("isWaiting", () => {
  const sent = [user("u1", "Go")]

  it("is false when idle or failed", () => {
    expect(isWaiting(groupTranscript(sent, "idle"), "idle")).toBe(false)
    expect(isWaiting(groupTranscript(sent, "error"), "error")).toBe(false)
  })

  it("is true right after sending and between steps", () => {
    expect(isWaiting(groupTranscript(sent, "submitted"), "submitted")).toBe(true)
    const between = [...sent, agent("a1", [{ ...writing, state: "output-available", output: {} } as ChatMessage["parts"][number]])]
    expect(isWaiting(groupTranscript(between, "streaming"), "streaming")).toBe(true)
  })

  it("is false while text or tool input visibly streams", () => {
    const typing = [...sent, agent("a1", [{ type: "text", text: "Pla", state: "streaming" }])]
    expect(isWaiting(groupTranscript(typing, "streaming"), "streaming")).toBe(false)
    const tooling = [...sent, agent("a1", [writing])]
    expect(isWaiting(groupTranscript(tooling, "streaming"), "streaming")).toBe(false)
  })
})
