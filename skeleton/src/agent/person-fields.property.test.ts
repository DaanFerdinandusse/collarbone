import fc from "fast-check"
import { describe, expect, test } from "vitest"

import { jsonEqual } from "../doc/equal"
import { applyOps, changedFields, personChangedFields } from "../doc/ops"
import { seeDocument, seeResult, type SeenRevisions } from "../doc/seen"
import { dataArbFor, docArb, parsed } from "../doc/test-support/arbitraries"
import { testRegistry as registry } from "../doc/test-support/registry"
import type { Applied, Doc } from "../doc/types"
import { planSubmission } from "./doc-tools"

// One agent turn with the person editing during it. The agent reads the document whenever it
// likes, so the revision check alone lets its full-replace updates through; the per-field rule is
// what keeps the person's text.

type Step =
  | { who: "person"; block: number; seed: number }
  | { who: "agent"; what: "read" }
  | { who: "agent"; what: "update" | "remove"; block: number; seed: number }

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ who: fc.constant("person" as const), block: fc.nat(), seed: fc.integer() }) },
  { weight: 2, arbitrary: fc.constant({ who: "agent", what: "read" } as const) },
  {
    weight: 5,
    arbitrary: fc.record({
      who: fc.constant("agent" as const),
      what: fc.constantFrom("update" as const, "update" as const, "remove" as const),
      block: fc.nat(),
      seed: fc.integer(),
    }),
  },
)

const MISSING = Symbol("missing")
const asRecord = (value: unknown) => value as Record<string, unknown>

describe("the person's edits during an agent turn", () => {
  // Feature: editing-together, Property 6: A field the person changed during the agent's turn keeps the person's value
  test("a field the person changed during the agent's turn keeps the person's value", () => {
    fc.assert(
      fc.property(docArb, fc.array(stepArb, { minLength: 1, maxLength: 24 }), (start, steps) => {
        fc.pre(start.blocks.length > 0)
        let doc: Doc = start
        const startSeq = start.seq
        const log: Applied[] = []
        let seen: SeenRevisions = seeDocument(start)
        // What the person typed this turn: block id -> field -> their latest value.
        const theirs = new Map<string, Map<string, unknown>>()
        let call = 0

        for (const step of steps) {
          if (doc.blocks.length === 0) break
          if (step.who === "agent" && step.what === "read") {
            seen = seeDocument(doc)
            continue
          }
          const target = doc.blocks[step.block % doc.blocks.length]
          const data = parsed(target.type, fc.sample(dataArbFor(target.type), { numRuns: 1, seed: step.seed })[0])

          if (step.who === "person") {
            const result = applyOps(doc, { opId: `h${call++}`, actor: "human", ops: [{ kind: "update", id: target.id, data }] }, registry)
            if (result.applied.ops.length === 0) continue
            // An update that changes nothing is not an edit.
            const changed = changedFields(target.data, data)
            if (changed.length > 0) {
              const fields = theirs.get(target.id) ?? new Map<string, unknown>()
              for (const field of changed) fields.set(field, field in asRecord(data) ? asRecord(data)[field] : MISSING)
              theirs.set(target.id, fields)
            }
            doc = result.doc
            log.push(result.applied)
            continue
          }

          const personChanges = personChangedFields(log.filter((entry) => entry.seq > startSeq))
          const input = step.what === "update" ? { id: target.id, data: registry.blockToItem({ ...target, data }) } : { id: target.id }
          const plan = planSubmission(step.what === "update" ? "update_block" : "remove_block", input, {
            registry,
            doc,
            seen,
            opId: `a${call++}`,
            personChanges,
          })
          if (plan.ops.length > 0) {
            const result = applyOps(doc, { opId: `a${call}`, actor: "agent", ops: plan.ops }, registry)
            doc = result.doc
            log.push(result.applied)
            seen = seeResult(seen, result)
          }

          for (const [id, fields] of theirs) {
            const block = doc.blocks.find((candidate) => candidate.id === id)
            expect(block, `block ${id} the person edited was removed`).toBeDefined()
            for (const [field, value] of fields) {
              const now = field in asRecord(block?.data) ? asRecord(block?.data)[field] : MISSING
              expect(value === MISSING ? now === MISSING : jsonEqual(now, value), `${id}.${field} lost the person's value`).toBe(true)
            }
          }
        }
      }),
      { numRuns: 300 },
    )
  })
})
