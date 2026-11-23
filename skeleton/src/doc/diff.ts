// diffDocs: the human ops that turn a baseline into what the editor shows now.
//
// Output order: removes first, then one pass over `current` in order emitting inserts, moves and
// updates. A block keeps its place when it is on a longest increasing run of baseline positions,
// so the number of moves is the minimum. A block whose type changed is removed and inserted
// again with the same id (an update never changes the type).
//
// Ghost blocks are ignored on both sides, so a diff never mentions a ghost id (promise 2).
// If `current` holds an id twice (an editor bug), only the first occurrence counts.

import { jsonEqual } from "./equal"
import { isGhostId } from "./ids"
import type { BlockContent, BlockId, Doc, Op } from "./types"

type BlockList = readonly BlockContent[] | Pick<Doc, "blocks">

function listOf(input: BlockList): readonly BlockContent[] {
  const blocks = "blocks" in input ? input.blocks : input
  const seen = new Set<BlockId>()
  return blocks.filter((block) => {
    if (isGhostId(block.id) || seen.has(block.id)) return false
    seen.add(block.id)
    return true
  })
}

export function diffDocs(baseline: BlockList, current: BlockList): Op[] {
  const base = listOf(baseline)
  const next = listOf(current)
  const baseIndex = new Map(base.map((block, i) => [block.id, i]))
  const baseById = new Map(base.map((block) => [block.id, block]))
  const nextById = new Map(next.map((block) => [block.id, block]))

  const kept = (block: BlockContent): boolean => baseById.get(block.id)?.type === block.type

  const ops: Op[] = []
  for (const block of base) {
    if (nextById.get(block.id)?.type !== block.type) ops.push({ kind: "remove", id: block.id })
  }

  const stay = longestIncreasingRun(next.filter(kept).map((block) => block.id), baseIndex)

  let prev: BlockId | null = null
  for (const block of next) {
    if (!kept(block)) {
      ops.push({ kind: "insert", block: { id: block.id, type: block.type, data: block.data }, after: prev })
    } else {
      if (!stay.has(block.id)) ops.push({ kind: "move", id: block.id, after: prev })
      if (!jsonEqual(baseById.get(block.id)?.data, block.data)) ops.push({ kind: "update", id: block.id, data: block.data })
    }
    prev = block.id
  }
  return ops
}

/** The ids on one longest run whose baseline positions increase (patience sorting, O(n log n)). */
function longestIncreasingRun(ids: readonly BlockId[], position: ReadonlyMap<BlockId, number>): Set<BlockId> {
  const tails: number[] = [] // tails[k] = index into ids of the smallest tail of a run of length k + 1
  const parent: number[] = new Array<number>(ids.length).fill(-1)
  const pos = (i: number): number => position.get(ids[i]) ?? -1
  ids.forEach((_, i) => {
    let lo = 0
    let hi = tails.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (pos(tails[mid]) < pos(i)) lo = mid + 1
      else hi = mid
    }
    if (lo > 0) parent[i] = tails[lo - 1]
    tails[lo] = i
  })
  const run = new Set<BlockId>()
  for (let i = tails.length > 0 ? tails[tails.length - 1] : -1; i >= 0; i = parent[i]) run.add(ids[i])
  return run
}
