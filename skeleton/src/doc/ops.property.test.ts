import fc from "fast-check"
import { expect, test } from "vitest"

import { isGhostId } from "./ids"
import { applyOps, commitSubmission, type LogState } from "./ops"
import {
  alwaysBadOpArb,
  blockIdArb,
  dataArbFor,
  docAndSubmissionArb,
  docAndSubmissionsArb,
  docArb,
  opArb,
  parsed,
  contentInputArb,
} from "./test-support/arbitraries"
import { testRegistry } from "./test-support/registry"
import type { Actor, Block, Doc, Op, Submission } from "./types"

const RUNS = { numRuns: 300 }

function idsOf(op: Op): string[] {
  switch (op.kind) {
    case "insert":
      return op.after === null ? [op.block.id] : [op.block.id, op.after]
    case "move":
      return op.after === null ? [op.id] : [op.id, op.after]
    default:
      return [op.id]
  }
}

function runAll(doc: Doc, submissions: Submission[]): LogState {
  return submissions.reduce<LogState>((state, s) => commitSubmission(state, s, testRegistry).state, { doc, log: [] })
}

/** A document, some ops already applied in the same submission, and the working document after them. */
const withPrefixArb = docAndSubmissionArb.map(({ doc, submission }) => ({
  doc,
  prefix: submission.ops,
  working: applyOps(doc, { ...submission, actor: "human" }, testRegistry).doc,
}))

// Feature: document-ops, Property 1: One bad operation never blocks its siblings
test("one bad operation never blocks its siblings", () => {
  fc.assert(
    fc.property(docAndSubmissionArb, alwaysBadOpArb, fc.nat(), ({ doc, submission }, bad, where) => {
      const at = where % (submission.ops.length + 1)
      const withBad = [...submission.ops.slice(0, at), bad as Op, ...submission.ops.slice(at)]
      const clean = applyOps(doc, submission, testRegistry)
      const dirty = applyOps(doc, { ...submission, ops: withBad }, testRegistry)

      expect(dirty.doc).toEqual(clean.doc)
      expect(dirty.applied).toEqual(clean.applied)
      expect(dirty.rejected.find((r) => r.index === at)?.op).toBe(bad)
      const others = dirty.rejected
        .filter((r) => r.index !== at)
        .map((r) => ({ ...r, index: r.index > at ? r.index - 1 : r.index }))
      expect(others).toEqual(clean.rejected)
    }),
    RUNS,
  )
})

// Feature: document-ops, Property 2: A ghost id is never stored
test("a ghost id is never stored", () => {
  fc.assert(
    fc.property(docAndSubmissionsArb, ({ doc, submissions }) => {
      const state = runAll(doc, submissions)
      expect(state.doc.blocks.filter((b) => isGhostId(b.id))).toEqual([])
      for (const entry of state.log) for (const op of entry.ops) expect(idsOf(op).filter(isGhostId)).toEqual([])
      for (const entry of state.log) {
        for (const r of entry.rejected) {
          const op = r.op as Partial<Op> | null
          const named = op && typeof op === "object" && op.kind ? idsOf(op as Op) : []
          if (named.some(isGhostId)) expect(r.reason === "ghost-id" || r.reason === "invalid-op").toBe(true)
        }
      }
    }),
    RUNS,
  )
})

// Feature: document-ops, Property 3: The person's edit always lands
test("the person's edit always lands", () => {
  const caseArb = withPrefixArb.chain(({ doc, prefix, working }) => {
    const insert = fc.record({
      kind: fc.constant("insert" as const),
      content: contentInputArb,
      after: fc.option(fc.oneof(blockIdArb, ...(working.blocks.length ? [fc.constantFrom(...working.blocks.map((b) => b.id))] : [])), { nil: null }),
    })
    const options: fc.Arbitrary<{ kind: "insert" | "update" | "remove"; [k: string]: unknown }>[] = [insert]
    if (working.blocks.length > 0) {
      const target = fc.constantFrom(...working.blocks)
      options.push(
        target.chain((b) =>
          fc.record({ kind: fc.constant("update" as const), id: fc.constant(b.id), data: dataArbFor(b.type), expectedV: fc.option(fc.nat(9), { nil: undefined }) }),
        ),
        target.chain((b) => fc.record({ kind: fc.constant("remove" as const), id: fc.constant(b.id), expectedV: fc.option(fc.nat(9), { nil: undefined }) })),
      )
    }
    return fc.record({ doc: fc.constant(doc), prefix: fc.constant(prefix), working: fc.constant(working), edit: fc.oneof(...options) })
  })

  fc.assert(
    fc.property(caseArb, ({ doc, prefix, working, edit }) => {
      const freshId = "human1"
      const op: Op =
        edit.kind === "insert"
          ? { kind: "insert", block: { id: freshId, ...(edit.content as { type: string; data: unknown }) }, after: edit.after as string | null }
          : edit.kind === "update"
            ? { kind: "update", id: edit.id as string, data: edit.data, expectedV: edit.expectedV as number | undefined }
            : { kind: "remove", id: edit.id as string, expectedV: edit.expectedV as number | undefined }
      const res = applyOps(doc, { opId: "h", actor: "human", ops: [...prefix, op] }, testRegistry)

      expect(res.rejected.find((r) => r.index === prefix.length)).toBeUndefined()
      if (op.kind === "insert") {
        const content = edit.content as { type: string; data: unknown }
        expect(res.doc.blocks.find((b) => b.id === freshId)).toEqual({ id: freshId, type: content.type, data: parsed(content.type, content.data), v: 1, by: "human" })
      } else if (op.kind === "update") {
        const before = working.blocks.find((b) => b.id === op.id)!
        expect(res.doc.blocks.find((b) => b.id === op.id)).toEqual({ ...before, data: parsed(before.type, op.data), v: before.v + 1, by: "human" })
      } else {
        expect(res.doc.blocks.some((b) => b.id === op.id)).toBe(false)
      }
    }),
    RUNS,
  )
})

// Feature: document-ops, Property 4: The agent cannot overwrite a version it has not seen
test("the agent cannot overwrite a version it has not seen", () => {
  // The working document already carries edits by the person (the prefix applied as human ops).
  const caseArb = withPrefixArb
    .filter(({ working }) => working.blocks.length > 0)
    .chain(({ working }) =>
      fc.constantFrom(...working.blocks).chain((target) =>
        fc.record({
          working: fc.constant(working),
          target: fc.constant(target),
          kind: fc.constantFrom("update" as const, "remove" as const),
          data: dataArbFor(target.type),
          expectedV: fc.oneof(fc.constant(target.v), fc.nat(9), fc.constant(undefined)),
        }),
      ),
    )

  fc.assert(
    fc.property(caseArb, ({ working, target, kind, data, expectedV }) => {
      const op: Op = kind === "update" ? { kind, id: target.id, data, expectedV } : { kind, id: target.id, expectedV }
      const res = applyOps(working, { opId: "a", actor: "agent", ops: [op] }, testRegistry)
      const after = res.doc.blocks.find((b) => b.id === target.id)
      if (expectedV === target.v) {
        expect(res.rejected).toEqual([])
        if (kind === "remove") expect(after).toBeUndefined()
        else expect(after).toEqual({ ...target, data: parsed(target.type, data), v: target.v + 1, by: "agent" })
      } else {
        expect(res.rejected).toHaveLength(1)
        expect(res.rejected[0]).toMatchObject({ reason: "conflict", current: target })
        expect(after).toEqual(target)
        expect(res.doc.blocks).toEqual(working.blocks)
      }
    }),
    RUNS,
  )
})

// Feature: document-ops, Property 5: A repeated submission changes nothing
test("a repeated submission changes nothing", () => {
  fc.assert(
    fc.property(docAndSubmissionsArb, fc.nat(), ({ doc, submissions }, retryAt) => {
      // Retrying any earlier submission (same opId) at any point is harmless.
      const withRetry = submissions.length > 0 ? [...submissions, submissions[retryAt % submissions.length]] : submissions
      const once = new Map<string, Submission>()
      for (const s of withRetry) if (!once.has(s.opId)) once.set(s.opId, s)

      let state: LogState = { doc, log: [] }
      const firstResult = new Map<string, unknown>()
      for (const s of withRetry) {
        const before = state
        const { state: next, result } = commitSubmission(state, s, testRegistry)
        if (firstResult.has(s.opId)) {
          expect(result.duplicate).toBe(true)
          expect(next).toBe(before)
          expect({ ...result, duplicate: false }).toEqual(firstResult.get(s.opId))
        } else {
          firstResult.set(s.opId, result)
        }
        state = next
      }
      expect(state).toEqual(runAll(doc, [...once.values()]))
    }),
    RUNS,
  )
})

/**
 * Applies resolved ops with no tolerance: an insert of an existing id, a missing target or a
 * missing anchor throws. An accepted op must never need applyResolvedOp's tolerance on the server.
 */
function strictApply(blocks: readonly Block[], ops: readonly Op[], actor: Actor): Block[] {
  const out = [...blocks]
  const indexOf = (id: string) => {
    const i = out.findIndex((b) => b.id === id)
    if (i < 0) throw new Error(`missing ${id}`)
    return i
  }
  const place = (block: Block, after: string | null) => {
    const at = after === null ? 0 : indexOf(after) + 1
    out.splice(at, 0, block)
  }
  for (const op of ops) {
    if (op.kind === "insert") {
      if (out.some((b) => b.id === op.block.id)) throw new Error(`duplicate ${op.block.id}`)
      place({ ...op.block, v: 1, by: actor }, op.after)
    } else if (op.kind === "update") {
      const i = indexOf(op.id)
      out[i] = { ...out[i], data: op.data, v: out[i].v + 1, by: actor }
    } else if (op.kind === "remove") {
      out.splice(indexOf(op.id), 1)
    } else {
      const [block] = out.splice(indexOf(op.id), 1)
      place(block, op.after)
    }
  }
  return out
}

// Feature: document-ops, Property 6: Block ids stay unique
test("block ids stay unique", () => {
  fc.assert(
    fc.property(docAndSubmissionsArb, ({ doc, submissions }) => {
      let state: LogState = { doc, log: [] }
      for (const s of submissions) {
        const before = state.doc
        const { state: next, result } = commitSubmission(state, s, testRegistry)
        state = next
        const ids = state.doc.blocks.map((b) => b.id)
        expect(new Set(ids).size).toBe(ids.length)
        // Every accepted insert names a fresh id and every accepted op applies as stated.
        if (!result.duplicate) expect(strictApply(before.blocks, result.applied.ops, result.applied.actor)).toEqual(state.doc.blocks)
      }
    }),
    RUNS,
  )
})

test("generators: documents are valid and ops hit existing blocks", () => {
  // Guards the generators themselves, so the properties above are not vacuous.
  const stats = { accepted: 0, conflicts: 0, invalid: 0, ghost: 0 }
  fc.assert(
    fc.property(docArb.chain((d) => fc.tuple(fc.constant(d), fc.array(opArb(d), { maxLength: 8 }))), ([d, ops]) => {
      const res = applyOps(d, { opId: "x", actor: "agent", ops: ops as Op[] }, testRegistry)
      stats.accepted += res.applied.ops.length
      for (const r of res.rejected) {
        if (r.reason === "conflict") stats.conflicts++
        if (r.reason === "invalid-data" || r.reason === "unknown-type") stats.invalid++
        if (r.reason === "ghost-id") stats.ghost++
      }
    }),
    { numRuns: 300 },
  )
  expect(stats.accepted).toBeGreaterThan(100)
  expect(stats.conflicts).toBeGreaterThan(20)
  expect(stats.invalid).toBeGreaterThan(20)
  expect(stats.ghost).toBeGreaterThan(20)
})
