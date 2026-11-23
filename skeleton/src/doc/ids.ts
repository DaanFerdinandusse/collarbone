import { customAlphabet, nanoid } from "nanoid"

import type { BlockId } from "./types"

/** Ids with this prefix belong to streaming placeholders that live only in the client (promise 2). */
export const GHOST_PREFIX = "ghost-"

// Letters and digits only: block ids appear in the agent's outline and tool calls, where
// "-" and "_" invite copying mistakes.
const BLOCK_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
const mintBlockId = customAlphabet(BLOCK_ID_ALPHABET, 12)

const BLOCK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export function newBlockId(): BlockId {
  return mintBlockId()
}

export function newDocId(): string {
  return nanoid()
}

export function newOpId(): string {
  return nanoid()
}

export function isGhostId(id: unknown): boolean {
  return typeof id === "string" && id.startsWith(GHOST_PREFIX)
}

/** Deterministic, so a reload that replays the same tool call derives the same ghosts. */
export function ghostId(toolCallId: string, index: number): BlockId {
  return `${GHOST_PREFIX}${toolCallId}-${index}`
}

export function parseGhostId(id: string): { toolCallId: string; index: number } | null {
  if (!isGhostId(id)) return null
  const rest = id.slice(GHOST_PREFIX.length)
  const dash = rest.lastIndexOf("-")
  if (dash <= 0) return null
  const index = Number(rest.slice(dash + 1))
  if (!Number.isInteger(index) || index < 0) return null
  return { toolCallId: rest.slice(0, dash), index }
}

/** A storable block id: 1 to 64 of [A-Za-z0-9_-], never in the ghost namespace. */
export function isValidBlockId(id: unknown): id is BlockId {
  return typeof id === "string" && BLOCK_ID_PATTERN.test(id) && !isGhostId(id)
}

/** Drops ghost blocks; returns the same array when there are none. */
export function stripGhosts<T extends { id: string }>(blocks: readonly T[]): readonly T[] {
  return blocks.some((block) => isGhostId(block.id)) ? blocks.filter((block) => !isGhostId(block.id)) : blocks
}
