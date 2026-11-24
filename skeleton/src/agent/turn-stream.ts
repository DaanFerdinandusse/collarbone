// Reading a turn's durable stream on the server: the UI response for the
// prompt and listener routes, and the assistant message persistTurn saves.

import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai"
import { getRun } from "workflow/api"

import { assistantMessageIdFor, createChatUIChunkTransform, type ChatMessageMetadata, type ChatStreamPart } from "./stream"

const RUN_POLL_MS = 3_000
const RUN_END_GRACE_MS = 1_500
const TERMINAL = new Set(["completed", "failed", "cancelled"])

const turnMetadata = (turnId: string): ChatMessageMetadata => ({ turnId, kind: "turn" })

/** The run's stream as UI chunks, skipping the `uiStartIndex` chunks the client already has. */
export function turnUIStream({
  runId,
  turnId,
  uiStartIndex = 0,
}: {
  runId: string
  turnId: string
  uiStartIndex?: number
}): ReadableStream<UIMessageChunk> {
  return endWhenRunEnds(runId, getRun(runId).getReadable<ChatStreamPart>({ startIndex: 0 })).pipeThrough(
    createChatUIChunkTransform({ uiStartIndex, messageId: assistantMessageIdFor(turnId), metadata: turnMetadata(turnId) }),
  )
}

/**
 * Folds a run's stream into the assistant message the client rendered. `untilMarker`: stop at that
 * turn-marker (persistTurn reads its own stream while it is still open). `idleMs`: a cancelled run
 * never closes its stream, so give up after this long without a new part.
 */
export async function readTurnMessage({
  runId,
  turnId,
  untilMarker,
  idleMs,
}: {
  runId: string
  turnId: string
  untilMarker?: string
  idleMs?: number
}): Promise<UIMessage | undefined> {
  let source: ReadableStream<ChatStreamPart> = getRun(runId).getReadable<ChatStreamPart>({ startIndex: 0 })
  if (idleMs) source = source.pipeThrough(closeWhenIdle<ChatStreamPart>(idleMs))
  const stream = source.pipeThrough(
    createChatUIChunkTransform({ messageId: assistantMessageIdFor(turnId), metadata: turnMetadata(turnId), untilMarker }),
  )
  let last: UIMessage | undefined
  for await (const message of readUIMessageStream({ stream, onError: () => {} })) last = message
  return last
}

/**
 * A run that dies outside the workflow's own try/finally (cancelled, crashed) never closes its
 * stream, and a listener would hang. This polls the run status and ends the stream shortly after
 * the run is terminal. Cancelling it (the client went away) stops the polling and the source read.
 */
function endWhenRunEnds<T>(runId: string, source: ReadableStream<T>): ReadableStream<T> {
  const reader = source.getReader()
  let poll: ReturnType<typeof setInterval> | undefined
  let closed = false
  const finish = (controller: ReadableStreamDefaultController<T>) => {
    if (closed) return
    closed = true
    clearInterval(poll)
    void reader.cancel().catch(() => {})
    try {
      controller.close()
    } catch {
      // Already closed.
    }
  }
  return new ReadableStream<T>({
    start(controller) {
      poll = setInterval(() => {
        void getRun(runId)
          .status.then((status) => {
            if (closed || !TERMINAL.has(status)) return
            clearInterval(poll)
            setTimeout(() => finish(controller), RUN_END_GRACE_MS)
          })
          .catch(() => {})
      }, RUN_POLL_MS)
    },
    async pull(controller) {
      if (closed) return
      const next = await reader.read().catch(() => undefined)
      if (closed) return
      if (!next || next.done) finish(controller)
      else controller.enqueue(next.value)
    },
    cancel() {
      closed = true
      clearInterval(poll)
      return reader.cancel().catch(() => {})
    },
  })
}

function closeWhenIdle<T>(idleMs: number): TransformStream<T, T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return new TransformStream<T, T>({
    start(controller) {
      timer = setTimeout(() => controller.terminate(), idleMs)
    },
    transform(chunk, controller) {
      clearTimeout(timer)
      controller.enqueue(chunk)
      timer = setTimeout(() => controller.terminate(), idleMs)
    },
    flush() {
      clearTimeout(timer)
    },
  })
}
