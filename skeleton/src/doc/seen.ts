// The revisions the agent has seen (docs/architecture.md section 6): update_block and
// remove_block send `expectedV` = the revision the agent last saw, and prepareStep tells the agent
// which blocks changed since. A plain record, so it survives a durable workflow payload.

import type { Applied, Block, BlockId, Doc, Rejected } from "./types"

export type SeenRevisions = Readonly<Record<BlockId, number>>

/** Everything in the document, as `read_document` shows it. */
export function seeDocument(doc: Pick<Doc, "blocks">): SeenRevisions {
  return Object.fromEntries(doc.blocks.map((block) => [block.id, block.v]))
}

/** Blocks shown to the agent in a tool result (for example the current block of a conflict). */
export function seeBlocks(seen: SeenRevisions, blocks: readonly Pick<Block, "id" | "v">[]): SeenRevisions {
  if (blocks.length === 0) return seen
  const next = new Map(Object.entries(seen))
  for (const block of blocks) next.set(block.id, block.v)
  return Object.fromEntries(next)
}

/**
 * The result of one of the agent's own submissions: an insert is at v1, an accepted update is one
 * past the revision the agent sent (it was accepted only because that was current, so expectedV
 * must come from `expectedVFor`), a removed block is gone, a move keeps the revision. Conflicts
 * show the agent the person's version.
 * Apply each submission's result once (a duplicate result of a retried step counts once too).
 */
export function seeResult(seen: SeenRevisions, result: { applied: Applied; rejected: readonly Rejected[] }): SeenRevisions {
  // A Map inside, so an id such as "__proto__" stays an ordinary key.
  const next = new Map(Object.entries(seen))
  for (const op of result.applied.ops) {
    const v = op.kind === "insert" ? undefined : next.get(op.id)
    if (op.kind === "insert") next.set(op.block.id, 1)
    else if (op.kind === "update" && v !== undefined) next.set(op.id, v + 1)
    else if (op.kind === "remove") next.delete(op.id)
  }
  for (const rejection of result.rejected) if (rejection.current) next.set(rejection.current.id, rejection.current.v)
  return Object.fromEntries(next)
}

/** The expectedV for an agent update or remove; undefined when the agent never saw the block. */
export function expectedVFor(seen: SeenRevisions, id: BlockId): number | undefined {
  return Object.prototype.hasOwnProperty.call(seen, id) ? seen[id] : undefined
}

export interface ChangesSinceSeen {
  /** Blocks whose revision differs from the one the agent saw. */
  changed: Block[]
  /** Blocks the agent has never seen. */
  added: Block[]
  /** Blocks the agent saw that are gone. */
  removed: BlockId[]
}

/** What changed in the document since the agent last looked (for the prepareStep note). */
export function changesSinceSeen(doc: Pick<Doc, "blocks">, seen: SeenRevisions): ChangesSinceSeen {
  const present = new Set<BlockId>()
  const changed: Block[] = []
  const added: Block[] = []
  for (const block of doc.blocks) {
    present.add(block.id)
    const v = expectedVFor(seen, block.id)
    if (v === undefined) added.push(block)
    else if (v !== block.v) changed.push(block)
  }
  const removed = Object.keys(seen).filter((id) => !present.has(id))
  return { changed, added, removed }
}
