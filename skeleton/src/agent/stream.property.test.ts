import { fc, test } from "@fast-check/vitest"
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai"
import { describe, expect } from "vitest"

import type { Applied } from "../doc/types"
import { createChatUIChunkTransform, docOpPart, type ChatStreamPart } from "./stream"

// Arbitrary runs of a turn's stream: text, reasoning, tool calls with streamed input, step
// boundaries, document operations and persistence markers, in any order.

const word = fc.stringMatching(/^[a-z ]{1,6}$/)

function textBlock(kind: "text" | "reasoning", id: string, deltas: string[]): ChatStreamPart[] {
  return [
    { type: `${kind}-start`, id },
    ...deltas.map((text) => ({ type: `${kind}-delta`, id, text })),
    { type: `${kind}-end`, id },
  ] as ChatStreamPart[]
}

function toolCall(toolCallId: string, input: Record<string, string>, output: string): ChatStreamPart[] {
  const json = JSON.stringify(input)
  const pieces = json.match(/.{1,5}/g) ?? []
  return [
    { type: "tool-input-start", id: toolCallId, toolName: "write_blocks" },
    ...pieces.map((delta) => ({ type: "tool-input-delta", id: toolCallId, delta })),
    { type: "tool-input-end", id: toolCallId },
    { type: "tool-call", toolCallId, toolName: "write_blocks", input },
    { type: "tool-result", toolCallId, toolName: "write_blocks", input, output: { summary: output } },
  ] as ChatStreamPart[]
}

const segment = (n: number): fc.Arbitrary<ChatStreamPart[]> =>
  fc.oneof(
    fc.array(word, { minLength: 1, maxLength: 4 }).map((deltas) => textBlock("text", `t${n}`, deltas)),
    fc.array(word, { minLength: 1, maxLength: 3 }).map((deltas) => textBlock("reasoning", `r${n}`, deltas)),
    fc.tuple(fc.dictionary(fc.stringMatching(/^[a-z]{1,4}$/), word, { maxKeys: 3 }), word).map(([input, output]) =>
      toolCall(`call${n}`, input, output),
    ),
    fc.constant([{ type: "finish-step" }, { type: "start-step" }] as unknown as ChatStreamPart[]),
    fc.nat({ max: 3 }).map((ops) => [
      docOpPart({ seq: n + 1, opId: `op${n}`, actor: "agent", ops: Array.from({ length: ops }, (_, i) => ({ kind: "remove", id: `b${i}` })) } as Applied),
    ]),
    fc.constant([{ type: "turn-marker", id: `persist:${n}` }] as ChatStreamPart[]),
  )

const runs = fc
  .integer({ min: 0, max: 12 })
  .chain((length) => fc.tuple(...Array.from({ length }, (_, n) => segment(n))))
  .map((segments) => segments.flat())

async function transform(parts: readonly ChatStreamPart[], uiStartIndex = 0): Promise<UIMessageChunk[]> {
  const source = new ReadableStream<ChatStreamPart>({
    start(controller) {
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })
  const out: UIMessageChunk[] = []
  const reader = source.pipeThrough(createChatUIChunkTransform({ uiStartIndex, messageId: "a-turn" })).getReader()
  for (let next = await reader.read(); !next.done; next = await reader.read()) out.push(next.value)
  return out
}

async function messageOf(chunks: readonly UIMessageChunk[]): Promise<UIMessage | undefined> {
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  let last: UIMessage | undefined
  for await (const message of readUIMessageStream({ stream, onError: (error) => { throw error } })) last = message
  return last
}

const docOps = (chunks: readonly UIMessageChunk[]) =>
  chunks.flatMap((chunk) => (chunk.type === "data-doc-op" ? [chunk as unknown as { id: string; data: Applied }] : []))

describe("durable-agent-stream", () => {
  // Feature: durable-agent-stream, Property 1: Resuming from any chunk index yields the same messages
  test.prop([runs, fc.double({ min: 0, max: 1, noNaN: true })], { numRuns: 200 })(
    "resuming from any chunk index yields the same messages",
    async (parts, at) => {
      const full = await transform(parts)
      const n = Math.round(at * full.length)
      const resumed = [...full.slice(0, n), ...(await transform(parts, n))]
      expect(resumed).toEqual(full)
      expect(await messageOf(resumed)).toEqual(await messageOf(full))
    },
  )

  // Feature: durable-agent-stream, Property 2: Document operations survive the stream transform
  test.prop([runs, fc.double({ min: 0, max: 1, noNaN: true })], { numRuns: 200 })(
    "document operations survive the stream transform",
    async (parts, at) => {
      const sent = parts.flatMap((part) => (part.type === "data-doc-op" ? [part] : []))
      const full = await transform(parts)
      const out = docOps(full)
      expect(out.map((part) => part.id)).toEqual(sent.map((part) => part.id))
      expect(out.map((part) => part.data)).toEqual(sent.map((part) => part.data))
      expect(out.every((part) => (part as unknown as { transient?: boolean }).transient === true)).toBe(true)

      // A client that drops the connection after n chunks and resumes there sees each op once.
      const n = Math.round(at * full.length)
      const seen = [...docOps(full.slice(0, n)), ...docOps(await transform(parts, n))].map((part) => part.id)
      expect(seen).toEqual(sent.map((part) => part.id))
    },
  )
})
