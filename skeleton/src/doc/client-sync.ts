// Client-side reconcile, as pure functions (docs/architecture.md section 7).
//
// The client keeps three things:
//   base      the server document, built only from log entries applied in seq order;
//   local     what the editor shows: base plus the person's unconfirmed edits;
//   inFlight  submissions sent to the server whose log entry has not come back yet.
//
// The person's unconfirmed intent is `diffDocs(base, local)`. When a log entry arrives, base moves
// forward and that intent is re-applied on top of the new base ("rebase"), so:
//   - a block the person has not touched takes the server's version;
//   - a dirty block (unsent or in-flight content edits) keeps the person's version, and the
//     pending op settles it on the server, where the person wins;
//   - a dirty block the agent removed is put back, so the person's typing is never dropped.
// Once an in-flight submission is acknowledged its blocks are no longer dirty, and the client
// takes the server's block from then on.
//
// The browser layer applies `diffDocs(previous.local, next.local)` to the editor as programmatic
// writes; for a dirty block that diff is empty by construction.

import { diffDocs } from "./diff"
import { jsonEqual } from "./equal"
import { stripGhosts } from "./ids"
import { applyEntry, applyOps, MAX_OPS_PER_SUBMISSION } from "./ops"
import type { Applied, Block, BlockContent, BlockId, DataValidator, Doc, Op, Submission } from "./types"

export interface InFlight {
  readonly opId: string
  readonly ops: readonly Op[]
}

export interface ClientSync {
  readonly base: Doc
  readonly local: readonly Block[]
  readonly inFlight: readonly InFlight[]
  /** Entries received ahead of a missing seq, held until the gap is filled. */
  readonly early: readonly Applied[]
}

// In-flight ops were validated before they were sent; re-applying them needs no registry.
const TRUSTED: DataValidator = { validate: (_type, data) => ({ ok: true, data }) }

export function createClientSync(doc: Doc): ClientSync {
  return { base: doc, local: doc.blocks, inFlight: [], early: [] }
}

/** The person changed the editor. Ghost blocks are dropped; they are never part of the intent. */
export function editLocal(state: ClientSync, next: readonly BlockContent[]): ClientSync {
  const previous = new Map(state.local.map((block) => [block.id, block]))
  const baseById = new Map(state.base.blocks.map((block) => [block.id, block]))
  const local = stripGhosts(next).map((block): Block => {
    const before = previous.get(block.id)
    if (before && before.type === block.type && jsonEqual(before.data, block.data)) return before
    return { id: block.id, type: block.type, data: block.data, v: baseById.get(block.id)?.v ?? 0, by: "human" }
  })
  return { ...state, local }
}

/** The server document as it will be once every in-flight submission has landed (best guess). */
export function sentView(state: ClientSync): Doc {
  return state.inFlight.reduce(
    (doc, flight) => applyOps(doc, { opId: flight.opId, actor: "human", ops: [...flight.ops] }, TRUSTED).doc,
    state.base,
  )
}

/**
 * Takes the person's unsent edits (at most MAX_OPS_PER_SUBMISSION ops; call again while it returns
 * a submission) as one submission and marks it in flight. Ops whose data the
 * registry rejects (a field still being typed) stay local and dirty until they are valid. Data is
 * sent in its parsed form, and local takes that form too, so a block never stays dirty because of
 * a formatting difference.
 */
export function takeFlush(
  state: ClientSync,
  opId: string,
  registry: DataValidator,
): { state: ClientSync; submission: Submission | null } {
  const localById = new Map(state.local.map((block) => [block.id, block]))
  const normalized = new Map<BlockId, unknown>()
  // A new block that is held back is not on the server, so an op anchored after it would land at
  // the end there; it is anchored after the held block's own (resolved) anchor instead.
  const heldAnchor = new Map<BlockId, BlockId | null>()
  const anchor = (after: BlockId | null): BlockId | null =>
    after !== null && heldAnchor.has(after) ? (heldAnchor.get(after) ?? null) : after
  const ops: Op[] = []
  for (const op of diffDocs(sentView(state), state.local)) {
    // The rest goes in the next flush. Diff order makes any prefix safe: removes first, then the
    // blocks in document order, so an op is never anchored after a block a later op creates.
    if (ops.length === MAX_OPS_PER_SUBMISSION) break
    if (op.kind === "insert" || op.kind === "update") {
      const id = op.kind === "insert" ? op.block.id : op.id
      const type = op.kind === "insert" ? op.block.type : (localById.get(id)?.type ?? "")
      const valid = registry.validate(type, op.kind === "insert" ? op.block.data : op.data)
      if (!valid.ok) {
        if (op.kind === "insert") heldAnchor.set(id, anchor(op.after))
        continue
      }
      normalized.set(id, valid.data)
      ops.push(
        op.kind === "insert"
          ? { ...op, block: { ...op.block, data: valid.data }, after: anchor(op.after) }
          : { ...op, data: valid.data },
      )
    } else if (op.kind === "move") {
      ops.push({ ...op, after: anchor(op.after) })
    } else {
      ops.push(op)
    }
  }
  if (ops.length === 0) return { state, submission: null }
  const local = state.local.map((block) =>
    normalized.has(block.id) && !jsonEqual(block.data, normalized.get(block.id))
      ? { ...block, data: normalized.get(block.id) }
      : block,
  )
  return {
    state: { ...state, local, inFlight: [...state.inFlight, { opId, ops }] },
    submission: { opId, actor: "human", ops },
  }
}

/** Submissions to send again after a network error (same opId, so the server applies each once). */
export function inFlightSubmissions(state: ClientSync): Submission[] {
  return state.inFlight.map((flight) => ({ opId: flight.opId, actor: "human", ops: [...flight.ops] }))
}

/** Blocks with unsent or in-flight content edits (insert, update, remove). Moves do not count. */
export function dirtyIds(state: ClientSync): Set<BlockId> {
  const ids = new Set<BlockId>()
  const add = (op: Op): void => {
    if (op.kind === "insert") ids.add(op.block.id)
    else if (op.kind !== "move") ids.add(op.id)
  }
  for (const flight of state.inFlight) flight.ops.forEach(add)
  diffDocs(state.base, state.local).forEach(add)
  return ids
}

/**
 * Takes log entries from the stream, a POST response or a refetch: in any order, duplicated or
 * replayed from the start. Entries at or below base.seq are ignored; entries beyond a gap wait in
 * `early` (see `missingSince`). Each entry is applied on its own, then the intent is rebased.
 */
export function receive(state: ClientSync, entries: readonly Applied[]): ClientSync {
  const pending = new Map<number, Applied>()
  for (const entry of [...state.early, ...entries]) {
    if (entry.seq > state.base.seq && !pending.has(entry.seq)) pending.set(entry.seq, entry)
  }
  let current = state
  for (let next = pending.get(current.base.seq + 1); next; next = pending.get(current.base.seq + 1)) {
    const entry = next
    const base = applyEntry(current.base, entry)
    const local = rebase(current.base, current.local, base, dirtyIds(current))
    current = { ...current, base, local, inFlight: current.inFlight.filter((flight) => flight.opId !== entry.opId) }
  }
  const early = [...pending.values()].filter((entry) => entry.seq > current.base.seq).sort((a, b) => a.seq - b.seq)
  return { ...current, early }
}

/** The seq to fetch from (getOpsSince) when entries are waiting behind a gap; null otherwise. */
export function missingSince(state: ClientSync): number | null {
  return state.early.length > 0 ? state.base.seq : null
}

/** Re-applies the person's intent (local relative to the old base) on top of the new base. */
export function rebase(
  oldBase: Doc,
  local: readonly Block[],
  newBase: Doc,
  dirty: ReadonlySet<BlockId>,
): Block[] {
  const localOrder = local.map((block) => block.id)
  const localIndex = new Map(localOrder.map((id, i) => [id, i]))
  const localById = new Map(local.map((block) => [block.id, block]))
  let working: Block[] = [...newBase.blocks]
  // Membership index kept in step with `working`, so rebasing a long document stays linear per op.
  const present = new Set(working.map((block) => block.id))
  const has = (id: BlockId): boolean => present.has(id)

  // The nearest block before `id` in the person's order that exists in the working document.
  const anchorFor = (id: BlockId | null): BlockId | null => {
    if (id === null) return null
    for (let i = localIndex.get(id) ?? -1; i >= 0; i--) if (has(localOrder[i])) return localOrder[i]
    return has(id) ? id : null
  }
  const placeAfter = (block: Block, after: BlockId | null): void => {
    const rest = working.filter((b) => b.id !== block.id)
    const index = after === null ? 0 : rest.findIndex((b) => b.id === after) + 1
    working = [...rest.slice(0, index), block, ...rest.slice(index)]
    present.add(block.id)
  }
  const precedingId = (id: BlockId): BlockId | null => {
    const index = localIndex.get(id) ?? -1
    return index > 0 ? localOrder[index - 1] : null
  }
  const withLocalContent = (id: BlockId): Block => {
    const mine = localById.get(id) as Block
    const theirs = working.find((block) => block.id === id)
    return theirs ? { ...theirs, type: mine.type, data: mine.data } : mine
  }

  const covered = new Set<BlockId>()
  for (const op of diffDocs(oldBase, local)) {
    switch (op.kind) {
      case "remove":
        working = working.filter((block) => block.id !== op.id)
        present.delete(op.id)
        break
      case "insert":
        covered.add(op.block.id)
        placeAfter(withLocalContent(op.block.id), anchorFor(op.after))
        break
      case "update":
        covered.add(op.id)
        if (has(op.id)) working = working.map((block) => (block.id === op.id ? withLocalContent(op.id) : block))
        else placeAfter(withLocalContent(op.id), anchorFor(precedingId(op.id)))
        break
      case "move": {
        const block = working.find((b) => b.id === op.id)
        // A block the person only moved and the server removed stays removed.
        if (block) placeAfter(block, anchorFor(op.after))
        break
      }
    }
  }

  // In-flight edits whose content equals the old base are invisible to the diff; keep them too.
  for (const id of localOrder) {
    if (!dirty.has(id) || covered.has(id)) continue
    const mine = localById.get(id) as Block
    const theirs = working.find((block) => block.id === id)
    if (!theirs) placeAfter(mine, anchorFor(precedingId(id)))
    else if (theirs.type !== mine.type || !jsonEqual(theirs.data, mine.data)) {
      working = working.map((block) => (block.id === id ? withLocalContent(id) : block))
    }
  }
  return working
}
