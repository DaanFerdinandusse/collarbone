// Turns UI messages into what the transcript draws: one row per person's message, one agent row per
// turn (identity once), and the agent's parts in order. Pure; keys are stable from the first streamed
// chunk to the saved message, so nothing remounts when a turn settles.

import type { ChatMessage, ChatStatus } from "../../client/types"

export type ToolState = "input-streaming" | "input-available" | "output-available" | "output-error" | "other"

/** A tool call, whether the runtime streams it as `tool-<name>` or as `dynamic-tool`. */
export interface ToolCall {
  toolName: string
  toolCallId: string
  state: ToolState
  input: unknown
  output: unknown
  errorText: string | null
}

export interface Attachment {
  url: string
  mediaType: string
  name: string
}

export type AgentPart =
  | { kind: "text"; key: string; text: string; streaming: boolean }
  | { kind: "tool"; key: string; call: ToolCall }

export type TranscriptItem =
  | { kind: "user"; key: string; text: string; attachments: Attachment[] }
  | { kind: "agent"; key: string; parts: AgentPart[]; live: boolean }

type Part = ChatMessage["parts"][number]

const LIVE_STATUSES: ReadonlySet<ChatStatus> = new Set(["submitted", "streaming", "reconnecting", "offline"])

export function isLive(status: ChatStatus): boolean {
  return LIVE_STATUSES.has(status)
}

function toolState(state: unknown): ToolState {
  return state === "input-streaming" ||
    state === "input-available" ||
    state === "output-available" ||
    state === "output-error"
    ? state
    : "other"
}

/** Reads a tool part of either shape; null for every other part. */
export function toolCallOf(part: Part): ToolCall | null {
  let toolName: string
  if (part.type === "dynamic-tool") toolName = part.toolName
  else if (part.type.startsWith("tool-")) toolName = part.type.slice("tool-".length)
  else return null
  const p = part as { toolCallId?: unknown; state?: unknown; input?: unknown; output?: unknown; errorText?: unknown }
  return {
    toolName,
    toolCallId: typeof p.toolCallId === "string" ? p.toolCallId : "",
    state: toolState(p.state),
    input: p.input,
    output: p.output,
    errorText: typeof p.errorText === "string" ? p.errorText : null,
  }
}

function attachmentOf(part: Part): Attachment | null {
  if (part.type !== "file") return null
  const fallback = part.mediaType === "application/pdf" ? "Document.pdf" : "Image"
  return { url: part.url, mediaType: part.mediaType, name: part.filename?.trim() || fallback }
}

function agentPartsOf(message: ChatMessage): AgentPart[] {
  const parts: AgentPart[] = []
  message.parts.forEach((part, index) => {
    const key = `${message.id}:${index}`
    if (part.type === "text") {
      if (part.text.trim() === "") return
      parts.push({ kind: "text", key, text: part.text, streaming: part.state === "streaming" })
      return
    }
    const call = toolCallOf(part)
    if (call) parts.push({ kind: "tool", key: call.toolCallId ? `tool:${call.toolCallId}` : key, call })
    // step-start, reasoning, data and source parts are not drawn in the transcript.
  })
  return parts
}

/**
 * Groups messages into transcript rows. Consecutive assistant messages form one agent turn, so the
 * identity row shows once per turn. The last agent turn is `live` while the session is working.
 */
export function groupTranscript(messages: readonly ChatMessage[], status: ChatStatus): TranscriptItem[] {
  const items: TranscriptItem[] = []
  for (const message of messages) {
    if (message.role === "user") {
      const text = message.parts
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("\n\n")
        .trim()
      const attachments = message.parts.flatMap((part) => attachmentOf(part) ?? [])
      if (text || attachments.length) items.push({ kind: "user", key: message.id, text, attachments })
      continue
    }
    if (message.role !== "assistant") continue
    const parts = agentPartsOf(message)
    const last = items.at(-1)
    if (last?.kind === "agent") last.parts.push(...parts)
    else items.push({ kind: "agent", key: message.id, parts, live: false })
  }
  const last = items.at(-1)
  if (last?.kind === "agent" && isLive(status)) last.live = true
  return items.filter((item) => item.kind === "user" || item.parts.length > 0 || item.live)
}

/**
 * Whether the quiet "working" line should show: the agent owes an answer but nothing is visibly
 * moving (no text streaming in, no tool input streaming in).
 */
export function isWaiting(items: readonly TranscriptItem[], status: ChatStatus): boolean {
  if (!isLive(status)) return false
  if (status === "submitted") return true
  const last = items.at(-1)
  if (!last || last.kind === "user") return true
  const part = last.parts.at(-1)
  if (!part) return true
  if (part.kind === "text") return !part.streaming
  // A tool row that is still receiving input or running shows its own active state.
  return part.call.state === "output-available" || part.call.state === "output-error"
}
