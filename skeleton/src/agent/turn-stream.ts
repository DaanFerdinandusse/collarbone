// Reading a turn's durable stream on the server: the UI response for the
// prompt and listener routes, and the assistant message persistTurn saves.

import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai"
import { getRun } from "workflow/api"

import { assistantMessageIdFor, createChatUIChunkTransform, type ChatMessageMetadata, type ChatStreamPart } from "./stream"
import { runStateFromStatus } from "./turn-state"

const RUN_POLL_MS = 3_000
const RUN_END_GRACE_MS = 1_500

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
  const run = getRun(runId)
  const parts = readRunParts(run.getReadable<ChatStreamPart>({ startIndex: 0 }), { run })
  return parts.pipeThrough(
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
  if (idleMs) source = readRunParts(source, { idleMs })
  const stream = source.pipeThrough(
    createChatUIChunkTransform({ messageId: assistantMessageIdFor(turnId), metadata: turnMetadata(turnId), untilMarker }),
  )
  let last: UIMessage | undefined
  for await (const message of readUIMessageStream({ stream, onError: () => {} })) last = message
  return last
}

type ReadLimit = { run: ReturnType<typeof getRun> } | { idleMs: number }

/** Owns the source reader and its deadline so EOF, timeout and disconnect all release resources. */
function readRunParts(
  source: ReadableStream<ChatStreamPart>,
  limit: ReadLimit,
): ReadableStream<ChatStreamPart> {
  const input = source.getReader()
  let timer: ReturnType<typeof setTimeout> | undefined
  let finished = false

  const cleanup = () => {
    finished = true
    clearTimeout(timer)
  }
  const cancelInput = async () => {
    const cancellation = input.cancel()
    input.releaseLock()
    await cancellation.catch(() => undefined)
  }
  const closeAtDeadline = (output: ReadableStreamDefaultController<ChatStreamPart>, delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      cleanup()
      output.close()
      void cancelInput()
    }, delay)
  }

  return new ReadableStream<ChatStreamPart>({
    start(output) {
      if ("idleMs" in limit) {
        closeAtDeadline(output, limit.idleMs)
        return
      }

      const checkStatus = async () => {
        let terminal = false
        try {
          terminal = runStateFromStatus(await limit.run.status).kind === "terminal"
        } catch {
          // A temporary status failure should leave playback running.
        }
        if (finished) return
        if (terminal) closeAtDeadline(output, RUN_END_GRACE_MS)
        else timer = setTimeout(checkStatus, RUN_POLL_MS)
      }
      timer = setTimeout(checkStatus, RUN_POLL_MS)
    },
    async pull(output) {
      try {
        const part = await input.read()
        if (finished) return
        if (part.done) {
          cleanup()
          input.releaseLock()
          output.close()
          return
        }
        if ("idleMs" in limit) closeAtDeadline(output, limit.idleMs)
        output.enqueue(part.value)
      } catch (error) {
        if (finished) return
        cleanup()
        input.releaseLock()
        if ("idleMs" in limit) output.error(error)
        else output.close()
      }
    },
    cancel() {
      cleanup()
      return cancelInput()
    },
  })
}
