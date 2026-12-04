// The one durable stream a turn writes (one Workflow run = one turn = one stream) and the transform
// that turns it into UI message chunks. Pure: no server imports, so routes, steps and tests share it.
//
// @ai-sdk/workflow's own createModelCallToUIChunkTransform drops every part type it does not know,
// data parts included. So this module keeps its own transform that maps the
// agent's ModelCallStreamPart with the stock toUIMessageChunk and passes our own parts:
//
//   data-doc-op  -> a transient UI data part: { type: 'data-doc-op', id: opId, data: Applied }
//   turn-marker  -> nothing; persistTurn reads the run's own stream up to its marker
//   turn-error   -> an `error` chunk naming the problem
//
// Index counting matches the stock transform exactly (start and start-step at the beginning,
// finish-step and finish at the end, every mapped chunk counts), so `startIndex` from
// WorkflowChatTransport means the same thing here.

import { toUIMessageChunk, type ModelCallStreamPart } from "@ai-sdk/workflow"
import { getToolName, isToolUIPart, type ToolSet, type UIMessage, type UIMessageChunk } from "ai"

import type { Applied } from "../doc/types"

export interface DocOpPart {
  type: "data-doc-op"
  id: string
  data: Applied
  transient: true
}

export interface TurnMarkerPart {
  type: "turn-marker"
  id: string
}

export interface TurnErrorPart {
  type: "turn-error"
  errorText: string
}

export type ChatStreamPart = ModelCallStreamPart<ToolSet> | DocOpPart | TurnMarkerPart | TurnErrorPart

/** What a saved assistant message carries in `metadata`. */
export interface ChatMessageMetadata {
  turnId?: string
  kind?: "turn"
  createdAt?: string
  /** The person stopped this reply; it holds what was written until then. */
  stopped?: boolean
  /** Attachments of a user message (ids in the files table). */
  fileIds?: string[]
}

/** The assistant message of a turn has a deterministic id, so live, resumed and saved copies agree. */
export function assistantMessageIdFor(turnId: string): string {
  return `a-${turnId}`
}

export function docOpPart(entry: Applied): DocOpPart {
  return { type: "data-doc-op", id: entry.opId, data: entry, transient: true }
}

/** Maps one stored part to its UI chunk, or undefined when it has none. */
export function chatPartToUIChunk(part: ChatStreamPart): UIMessageChunk | undefined {
  switch (part.type) {
    case "data-doc-op":
      return { type: "data-doc-op", id: part.id, data: part.data, transient: true }
    case "turn-marker":
      return undefined
    case "turn-error":
      return { type: "error", errorText: part.errorText }
    default:
      return toUIMessageChunk(part)
  }
}

/**
 * Stored parts to UI chunks, with the start/step/finish frame around them.
 *
 * Resume: replay the source from index 0 and pass the client's UI chunk count as `uiStartIndex`.
 * `untilMarker` ends the output at that turn-marker instead of at the end of the source
 * (persistTurn reads a stream that is still open).
 */
export function createChatUIChunkTransform({
  uiStartIndex = 0,
  messageId,
  metadata,
  untilMarker,
}: {
  uiStartIndex?: number
  messageId?: string
  metadata?: ChatMessageMetadata
  untilMarker?: string
} = {}): ReadableWritablePair<UIMessageChunk, ChatStreamPart> {
  if (!Number.isSafeInteger(uiStartIndex) || uiStartIndex < 0) {
    throw new RangeError("uiStartIndex must be a non-negative safe integer")
  }
  const opening: UIMessageChunk = { type: "start" }
  if (messageId) opening.messageId = messageId
  if (metadata) opening.messageMetadata = metadata

  // Keep the frame and the resume cursor independent. The cursor counts actual chunks,
  // including the frame, and never counts a persistence marker.
  const encoder = new TransformStream<ChatStreamPart, UIMessageChunk>({
    start(output) {
      output.enqueue(opening)
      output.enqueue({ type: "start-step" })
    },
    transform(part, output) {
      switch (part.type) {
        case "turn-marker":
          if (untilMarker && part.id === untilMarker) {
            output.enqueue({ type: "finish-step" })
            output.enqueue({ type: "finish" })
            output.terminate()
          }
          break
        default: {
          const chunk = chatPartToUIChunk(part)
          if (chunk !== undefined) output.enqueue(chunk)
        }
      }
    },
    flush(output) {
      output.enqueue({ type: "finish-step" })
      output.enqueue({ type: "finish" })
    },
  })
  if (uiStartIndex === 0) return encoder

  let remaining = uiStartIndex
  const readable = encoder.readable.pipeThrough(new TransformStream<UIMessageChunk, UIMessageChunk>({
    transform(chunk, output) {
      if (remaining > 0) remaining -= 1
      else output.enqueue(chunk)
    },
  }))
  return { readable, writable: encoder.writable }
}

/**
 * A saved assistant message as UI chunks, for a prompt whose turn already finished: the client gets
 * the recorded answer through the same transport and no run starts. Without a message it is a bare
 * start and finish; `errorText` adds the turn's error before finish.
 */
export function messageToUIChunks(
  message: UIMessage | undefined,
  { messageId, errorText }: { messageId: string; errorText?: string },
): UIMessageChunk[] {
  const chunks: UIMessageChunk[] = [
    { type: "start", messageId, ...(message?.metadata ? { messageMetadata: message.metadata } : {}) },
    { type: "start-step" },
  ]
  let steps = 0
  let n = 0
  for (const part of message?.parts ?? []) {
    const id = `saved-${n++}`
    if (part.type === "step-start") {
      if (steps++ > 0) chunks.push({ type: "finish-step" }, { type: "start-step" })
    } else if (part.type === "text" || part.type === "reasoning") {
      const meta = part.providerMetadata ? { providerMetadata: part.providerMetadata } : {}
      const kind = part.type
      chunks.push(
        { type: `${kind}-start`, id, ...meta },
        { type: `${kind}-delta`, id, delta: part.text },
        { type: `${kind}-end`, id, ...meta },
      )
    } else if (isToolUIPart(part)) {
      const toolCallId = part.toolCallId
      chunks.push({ type: "tool-input-available", toolCallId, toolName: getToolName(part), input: part.input })
      if (part.state === "output-available") chunks.push({ type: "tool-output-available", toolCallId, output: part.output })
      else if (part.state === "output-error") chunks.push({ type: "tool-output-error", toolCallId, errorText: part.errorText })
    }
  }
  if (errorText) chunks.push({ type: "error", errorText })
  chunks.push({ type: "finish-step" }, { type: "finish" })
  return chunks
}
