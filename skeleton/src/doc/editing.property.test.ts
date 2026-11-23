import fc from "fast-check"
import { expect, test } from "vitest"

import { jsonEqual } from "./equal"
import { commitSubmission, type LogState } from "./ops"
import { dataArbs, docArb } from "./test-support/arbitraries"
import { testRegistry } from "./test-support/registry"
import type { Actor, BlockId, Op } from "./types"

const dataPerTypeArb = fc.record(dataArbs) as fc.Arbitrary<Record<string, unknown>>

const actionArb = fc.oneof(
  fc.record({ kind: fc.constant("human-update" as const), target: fc.nat(), data: dataPerTypeArb }),
  fc.record({ kind: fc.constant("human-remove" as const), target: fc.nat() }),
  fc.record({ kind: fc.constant("agent-read" as const) }),
  fc.record({ kind: fc.constant("agent-update" as const), target: fc.nat(), data: dataPerTypeArb, guess: fc.option(fc.nat(9), { nil: undefined }) }),
  fc.record({ kind: fc.constant("agent-remove" as const), target: fc.nat(), guess: fc.option(fc.nat(9), { nil: undefined }) }),
  fc.record({ kind: fc.constant("agent-insert" as const), after: fc.nat(), data: dataPerTypeArb }),
)

// Feature: editing-together, Property 2: A value the person set survives until the person or an agent that read it changes it
test("a value the person set survives until the person or an agent that read it changes it", () => {
  fc.assert(
    fc.property(docArb, fc.array(actionArb, { maxLength: 40 }), (doc, actions) => {
      let state: LogState = { doc, log: [] }
      // What the agent has seen of each block: from reads and from the results of its own writes.
      // `guess` makes some writes use a revision the agent never saw.
      const seen = new Map<BlockId, number>()
      const personSet = new Map<BlockId, { data: unknown; v: number }>()
      let n = 0

      const submit = (actor: Actor, op: Op) => {
        const { state: next, result } = commitSubmission(state, { opId: `s${n++}`, actor, ops: [op] }, testRegistry)
        state = next
        return result.applied.ops.length === 1
      }
      const pick = (target: number) => state.doc.blocks[target % state.doc.blocks.length]

      for (const action of actions) {
        if (action.kind === "agent-read") {
          for (const b of state.doc.blocks) seen.set(b.id, b.v)
        } else if (action.kind === "agent-insert") {
          const anchor = state.doc.blocks.length ? state.doc.blocks[action.after % state.doc.blocks.length].id : null
          const id = `a${n}`
          if (submit("agent", { kind: "insert", block: { id, type: "tip", data: action.data.tip }, after: anchor })) seen.set(id, 1)
        } else if (state.doc.blocks.length > 0) {
          const block = pick(action.target)
          if (action.kind === "human-update") {
            expect(submit("human", { kind: "update", id: block.id, data: action.data[block.type] })).toBe(true)
            const now = state.doc.blocks.find((b) => b.id === block.id)!
            personSet.set(block.id, { data: now.data, v: now.v })
          } else if (action.kind === "human-remove") {
            expect(submit("human", { kind: "remove", id: block.id })).toBe(true)
            personSet.delete(block.id)
          } else {
            const expectedV = action.guess ?? seen.get(block.id)
            const op: Op =
              action.kind === "agent-update"
                ? { kind: "update", id: block.id, data: action.data[block.type], expectedV }
                : { kind: "remove", id: block.id, expectedV }
            const readBefore = seen.get(block.id)
            if (submit("agent", op)) {
              const set = personSet.get(block.id)
              // Accepted only when the agent's revision is the current one, which includes the
              // person's value: an agent that did not read it cannot replace it.
              if (set && action.guess === undefined) expect(readBefore).toBeGreaterThanOrEqual(set.v)
              if (set) expect(expectedV).toBe(set.v)
              personSet.delete(block.id)
              if (op.kind === "update") seen.set(block.id, block.v + 1)
              else seen.delete(block.id)
            }
          }
        }

        for (const [id, set] of personSet) {
          const block = state.doc.blocks.find((b) => b.id === id)
          expect(block).toBeDefined()
          expect(jsonEqual(block!.data, set.data)).toBe(true)
          expect(block!.v).toBe(set.v)
        }
      }
    }),
    { numRuns: 300 },
  )
})
