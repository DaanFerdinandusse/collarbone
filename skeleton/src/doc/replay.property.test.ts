import fc from "fast-check"
import { expect, test } from "vitest"

import { commitSubmission, resultOf, type LogState } from "./ops"
import { entriesAfterGap, replay } from "./replay"
import { docAndSubmissionsArb } from "./test-support/arbitraries"
import { testRegistry } from "./test-support/registry"
import type { Applied, Doc } from "./types"

/** The server side: every committed document and the log (one entry per new opId). */
const historyArb = docAndSubmissionsArb.map(({ doc, submissions }) => {
  const docs: Doc[] = [doc]
  let state: LogState = { doc, log: [] }
  for (const s of submissions) {
    const next = commitSubmission(state, s, testRegistry).state
    if (next !== state) docs.push(next.doc)
    state = next
  }
  const entries: Applied[] = state.log.map((entry) => resultOf(entry).applied)
  return { docs, entries }
})

// Feature: document-ops, Property 7: Replay from any point converges
test("replay from any point converges", () => {
  const caseArb = historyArb.chain(({ docs, entries }) =>
    fc.record({
      docs: fc.constant(docs),
      entries: fc.constant(entries),
      start: fc.nat(docs.length - 1),
      // Every entry delivered at least once, plus duplicates, in any order, in chunks.
      order: fc.shuffledSubarray(entries, { minLength: entries.length, maxLength: entries.length }),
      extra: fc.array(fc.constantFrom(...(entries.length ? entries : [null])), { maxLength: 6 }),
      chunks: fc.array(fc.nat(5), { maxLength: 8 }),
    }),
  )

  fc.assert(
    fc.property(caseArb, ({ docs, start, order, extra, chunks }) => {
      const final = docs[docs.length - 1]
      const deliveries = [...order, ...extra.filter((e): e is Applied => e !== null)]

      // One call with everything converges.
      expect(replay(docs[start], deliveries)).toEqual(final)

      // Chunked delivery converges when the caller keeps what lies beyond a gap.
      let client = docs[start]
      let held: Applied[] = []
      let rest = [...deliveries]
      for (const size of [...chunks, rest.length]) {
        const chunk = rest.slice(0, size)
        rest = rest.slice(size)
        const batch = [...held, ...chunk]
        client = replay(client, batch)
        held = entriesAfterGap(client, batch)
      }
      expect(client).toEqual(final)

      // Replaying the whole stream again from the start changes nothing.
      expect(replay(final, deliveries)).toBe(final)
    }),
    { numRuns: 300 },
  )
})
