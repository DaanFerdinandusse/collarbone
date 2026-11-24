// The transcript in both directions. Pure.
//
//   finalizeTurnMessage: the assistant message read back from the run's stream (what the client
//     rendered), made safe to store and to send back to the model.
//   toModelHistory: stored UIMessage[] to the ModelMessage[] the next turn sends.

import { convertToModelMessages, isToolUIPart, type ModelMessage, type UIMessage } from "ai"

import { budgetHistory, HISTORY_TOKEN_BUDGET } from "./history"
import { STOPPED_TOOL_ERROR } from "../client/types"
import type { ChatMessageMetadata } from "./stream"

type Part = UIMessage["parts"][number]

export { STOPPED_TOOL_ERROR }

/** The URL scheme a file part carries on its way to the model; the model step loads the bytes. */
export const FILE_URL_SCHEME = "collarbone-file:"

/** The browser URL of an uploaded file (GET /api/files/[fileId]). */
export function fileUrl(fileId: string): string {
  return `/api/files/${encodeURIComponent(fileId)}`
}

const FILE_URL = /^\/api\/files\/([^/?#]+)$/

/**
 * Settles every part so the stored message is final and replayable: unfinished tool calls become
 * output-error (a stop or crash mid-tool), streaming states become done, empty texts go.
 */
export function finalizeTurnMessage(message: UIMessage, metadata: ChatMessageMetadata): UIMessage {
  const parts: Part[] = []
  for (const part of message.parts) {
    if (part.type === "text") {
      if (part.text.length > 0) parts.push({ ...part, state: "done" })
    } else if (part.type === "reasoning") {
      parts.push({ ...part, state: "done" })
    } else if (isToolUIPart(part)) {
      if (part.state === "output-error") {
        const aborted = metadata.stopped === true && /abort/i.test(part.errorText)
        parts.push(aborted ? { ...part, errorText: STOPPED_TOOL_ERROR } : part)
      } else if (part.state === "output-available" || part.state === "output-denied") {
        parts.push(part)
      } else {
        parts.push({ ...part, state: "output-error", input: part.input, errorText: STOPPED_TOOL_ERROR } as Part)
      }
    } else {
      parts.push(part)
    }
  }
  // Drop trailing step-starts that opened a step nothing was written into.
  while (parts.at(-1)?.type === "step-start") parts.pop()
  const merged = { ...(message.metadata as ChatMessageMetadata | undefined), ...metadata }
  return { ...message, role: "assistant", parts, metadata: merged }
}

/** True when a finalized message has something worth storing. */
export function hasContent(message: UIMessage): boolean {
  return message.parts.some((p) => p.type === "text" || p.type === "reasoning" || isToolUIPart(p))
}

/** A stored user file part points at /api/files/<id>; the model gets a collarbone-file: URL instead. */
function toModelFileUrls(message: UIMessage): UIMessage {
  if (!message.parts.some((part) => part.type === "file")) return message
  return {
    ...message,
    parts: message.parts.map((part) => {
      if (part.type !== "file") return part
      const id = FILE_URL.exec(part.url)?.[1]
      return id ? { ...part, url: `${FILE_URL_SCHEME}${id}` } : part
    }),
  }
}

/**
 * The model history for a turn. Unsettled assistant messages (a crash before the reply was
 * finalized) are settled first, so a tool call never goes out without its result. Data parts are UI
 * only. The result is cut to a token budget.
 */
export async function toModelHistory(
  messages: readonly UIMessage[],
  { maxTokens = HISTORY_TOKEN_BUDGET }: { maxTokens?: number } = {},
): Promise<ModelMessage[]> {
  const settled = messages.map((m) =>
    m.role === "assistant" ? finalizeTurnMessage(m, (m.metadata as ChatMessageMetadata | undefined) ?? {}) : toModelFileUrls(m),
  )
  const converted = await convertToModelMessages(settled, { convertDataPart: () => undefined })
  return budgetHistory(converted, maxTokens)
}
