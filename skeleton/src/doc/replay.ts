import { applyEntry } from "./ops"
import type { Applied, Doc } from "./types"

/**
 * Applies log entries to a document by seq. Entries with `seq <= doc.seq` are skipped, so a stream
 * replayed from its start after a reload changes nothing twice. Entries may arrive in any order and
 * more than once; application stops at the first gap (the caller fetches the missing entries with
 * getOpsSince and replays again).
 */
export function replay(doc: Doc, entries: readonly Applied[]): Doc {
  const bySeq = new Map<number, Applied>()
  for (const entry of entries) if (entry.seq > doc.seq && !bySeq.has(entry.seq)) bySeq.set(entry.seq, entry)
  let current = doc
  for (let next = bySeq.get(current.seq + 1); next; next = bySeq.get(current.seq + 1)) {
    current = applyEntry(current, next)
  }
  return current
}

/**
 * Given the document `replay` returned, the entries it could not apply yet because an earlier seq
 * is missing. Empty when there is no gap.
 */
export function entriesAfterGap(replayed: Doc, entries: readonly Applied[]): Applied[] {
  return entries.filter((entry) => entry.seq > replayed.seq)
}
