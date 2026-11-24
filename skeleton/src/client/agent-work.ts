// What the agent is doing to the document right now, read from the chat's tool parts
// (docs/architecture.md sections 6 and 7):
//
//   ghosts  one per item of a write_blocks call whose input is streaming or not committed yet, with the
//           fields that have arrived (registry.preview). Ids are ghost-<toolCallId>-<i>.
//   locks   the block an update_block / remove_block call names, from the moment its input names it
//           until the call's result.
//
// Both end with the call (its data-doc-op or its result), with the stream (the chat is no longer
// running) and with the component that reads them. Pure: no React, no I/O.

import type { Registry } from "../blocks/registry"
import { jsonEqual } from "../doc/equal"
import { ghostId } from "../doc/ids"
import type { Block, BlockId } from "../doc/types"
import type { ChatMessage, ChatStatus, Ghost } from "./types"

const LIVE_STATES = new Set(["input-streaming", "input-available"])
const RUNNING: ReadonlySet<ChatStatus> = new Set(["submitted", "streaming", "reconnecting", "offline"])

interface LivePart {
  toolName: string
  toolCallId: string
  streaming: boolean
  input: Record<string, unknown>
}

function liveParts(messages: readonly ChatMessage[]): LivePart[] {
  return messages.flatMap((message) =>
    message.parts.flatMap((part): LivePart[] => {
      const p = part as { type: string; toolName?: unknown; toolCallId?: unknown; state?: unknown; input?: unknown }
      const toolName = p.type === "dynamic-tool" ? p.toolName : p.type.startsWith("tool-") ? p.type.slice(5) : null
      if (typeof toolName !== "string" || typeof p.toolCallId !== "string" || !LIVE_STATES.has(String(p.state))) return []
      const input = typeof p.input === "object" && p.input !== null && !Array.isArray(p.input) ? (p.input as Record<string, unknown>) : {}
      return [{ toolName, toolCallId: p.toolCallId, streaming: p.state === "input-streaming", input }]
    }),
  )
}

/** The tool call ids whose submission has been committed, from the opIds seen (`<turnId>:<toolCallId>`). */
export function committedCalls(opIds: Iterable<string>): Set<string> {
  const calls = new Set<string>()
  for (const opId of opIds) {
    for (let i = opId.indexOf(":"); i >= 0; i = opId.indexOf(":", i + 1)) calls.add(opId.slice(i + 1))
  }
  return calls
}

function ghostsOf(part: LivePart, registry: Registry, blocks: readonly Block[]): Ghost[] {
  // The anchor is declared before `blocks`, so it is complete once the list has started; before that
  // a half-streamed id could match the wrong block.
  const items = part.input.blocks
  if (!Array.isArray(items)) return []
  const after = typeof part.input.after === "string" ? part.input.after : null
  const ghosts: Ghost[] = []
  // A call whose ops already landed (a replay after a reload) matches the blocks after its anchor.
  let cursor: BlockId | null = after
  let replaying = true
  items.forEach((raw: unknown, index) => {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return
    const { type, ...fields } = raw as Record<string, unknown>
    if (typeof type !== "string" || !registry.has(type)) return
    const settled = !part.streaming || index < items.length - 1
    // The last field of the item still streaming may be cut off: a custom block shows it once it is
    // whole (a truncated photo id is a broken image). Text shows as it arrives.
    const keys = Object.keys(fields)
    const shown = settled || registry.isText(type) ? fields : Object.fromEntries(keys.slice(0, -1).map((key) => [key, fields[key]]))
    const preview = registry.preview(type, shown)
    if (!preview) return
    const complete = settled && preview.complete
    if (replaying && complete) {
      const next = cursor === null ? blocks[0] : blocks[blocks.findIndex((block) => block.id === cursor) + 1]
      if (next && next.type === type && jsonEqual(next.data, preview.data)) {
        cursor = next.id
        return
      }
    }
    replaying = false
    ghosts.push({
      id: ghostId(part.toolCallId, index),
      toolCallId: part.toolCallId,
      index,
      type,
      data: preview.data,
      complete,
      after: ghosts.at(-1)?.id ?? cursor,
    })
  })
  return ghosts
}

export interface AgentWork {
  ghosts: Ghost[]
  lockedIds: Set<BlockId>
}

export function agentWork(
  messages: readonly ChatMessage[],
  registry: Registry,
  { status, committed, blocks }: { status: ChatStatus; committed: ReadonlySet<string>; blocks: readonly Block[] },
): AgentWork {
  if (!RUNNING.has(status)) return { ghosts: [], lockedIds: new Set() }
  const parts = liveParts(messages).filter((part) => !committed.has(part.toolCallId))
  const ids = new Set(blocks.map((block) => block.id))
  const lockedIds = new Set<BlockId>()
  for (const part of liveParts(messages)) {
    // A lock holds until the call's result, also after its op has landed.
    if (part.toolName !== "update_block" && part.toolName !== "remove_block") continue
    const id = part.input.id
    // Only a whole id: a half-streamed one is a prefix of something else.
    if (typeof id === "string" && ids.has(id)) lockedIds.add(id)
  }
  return {
    ghosts: parts.filter((part) => part.toolName === "write_blocks").flatMap((part) => ghostsOf(part, registry, blocks)),
    lockedIds,
  }
}
