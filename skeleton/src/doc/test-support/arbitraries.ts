// fast-check generators for documents and ops over the test registry (text + stay + tip blocks).
import fc from "fast-check"

import { GHOST_PREFIX } from "../ids"
import type { Block, BlockContent, Doc, Op } from "../types"
import { testRegistry } from "./registry"

// Short ids from a small alphabet, so generated ops often hit existing blocks.
export const blockIdArb = fc.stringMatching(/^[a-f0-9]{1,3}$/)
export const ghostIdArb = fc.string({ minLength: 1, maxLength: 6 }).map((s) => `${GHOST_PREFIX}${s}`)

const styledArb = fc.record(
  {
    type: fc.constant("text" as const),
    text: fc.string({ maxLength: 12 }),
    styles: fc.record(
      { bold: fc.boolean(), italic: fc.boolean(), underline: fc.boolean(), strike: fc.boolean(), code: fc.boolean() },
      { requiredKeys: [] },
    ),
  },
  { requiredKeys: ["type", "text"] },
)
const linkArb = fc.record({
  type: fc.constant("link" as const),
  href: fc.constantFrom("https://example.com/a", "/doc/1", "#top", "mailto:a@example.com"),
  content: fc.array(styledArb, { maxLength: 2 }),
})
const richTextArb = fc.oneof(fc.string({ maxLength: 24 }), fc.array(fc.oneof(styledArb, linkArb), { maxLength: 3 }))

/** Valid input data per block type (the form an agent or person submits). */
export const dataArbs: Record<string, fc.Arbitrary<unknown>> = {
  paragraph: fc.record({ text: richTextArb }),
  bullet: fc.record({ text: richTextArb }),
  numbered: fc.record({ text: richTextArb }),
  quote: fc.record({ text: richTextArb }),
  heading: fc.record({ text: richTextArb, level: fc.constantFrom(1, 2, 3) }, { requiredKeys: ["text"] }),
  divider: fc.constant({}),
  stay: fc.record(
    { name: fc.string({ minLength: 1, maxLength: 20 }), nights: fc.integer({ min: 1, max: 60 }), note: fc.string({ maxLength: 20 }) },
    { requiredKeys: ["name", "nights"] },
  ),
  tip: fc.record(
    { text: fc.string({ minLength: 1, maxLength: 20 }), tags: fc.array(fc.string({ minLength: 1, maxLength: 6 }), { maxLength: 3 }) },
    { requiredKeys: ["text"] },
  ),
}

export const BLOCK_TYPES = Object.keys(dataArbs)

export const contentInputArb: fc.Arbitrary<{ type: string; data: unknown }> = fc
  .constantFrom(...BLOCK_TYPES)
  .chain((type) => dataArbs[type].map((data) => ({ type, data })))

/** Parses through the registry; the generators only produce valid data, so failure is a bug. */
export function parsed(type: string, data: unknown): unknown {
  const result = testRegistry.validate(type, data)
  if (!result.ok) throw new Error(`generator produced invalid ${type} data: ${result.message}`)
  return result.data
}

export function dataArbFor(type: string): fc.Arbitrary<unknown> {
  return dataArbs[type] ?? fc.constant({})
}

/** Data that every block type's schema (or the registry) refuses. */
export const invalidContentArb: fc.Arbitrary<{ type: string; data: unknown }> = fc.constantFrom(
  { type: "stay", data: { name: "", nights: 1 } },
  { type: "stay", data: { name: "x", nights: 0 } },
  { type: "stay", data: null },
  { type: "tip", data: { text: 5 } },
  { type: "tip", data: { text: "a", tags: ["1", "2", "3", "4"] } },
  { type: "heading", data: { text: "a", level: 9 } },
  { type: "paragraph", data: { text: 42 } },
  { type: "paragraph", data: { text: [{ type: "link", href: "javascript:alert(1)", content: [] }] } },
  { type: "hotel", data: { name: "unknown type" } },
  { type: "", data: {} },
)

export const storedContentArb: fc.Arbitrary<Omit<BlockContent, "id">> = contentInputArb.map(({ type, data }) => ({
  type,
  data: parsed(type, data),
}))

export const docArb: fc.Arbitrary<Doc> = fc
  .uniqueArray(blockIdArb, { maxLength: 10 })
  .chain((ids) =>
    fc.tuple(
      fc.constant(ids),
      fc.array(
        fc.record({
          content: storedContentArb,
          v: fc.integer({ min: 1, max: 5 }),
          by: fc.constantFrom("agent" as const, "human" as const),
        }),
        { minLength: ids.length, maxLength: ids.length },
      ),
      fc.nat(20),
    ),
  )
  .map(([ids, rest, seq]) => ({
    id: "doc1",
    title: "Test",
    seq,
    blocks: ids.map((id, i): Block => ({ id, type: rest[i].content.type, data: rest[i].content.data, v: rest[i].v, by: rest[i].by })),
  }))

const malformedOpArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant(null),
  fc.constant("insert"),
  fc.constant({ kind: "explode", id: "a" }),
  fc.constant({ kind: "update" }),
  fc.constant({ kind: "insert", block: { id: "a" }, after: null }),
  fc.constant({ kind: "remove", id: 7 }),
  fc.constant({ kind: "insert", block: { id: "bad id!", type: "divider", data: {} }, after: null }),
  fc.constant({ kind: "move", id: "a", after: "a" }),
)

/** An op that is rejected whatever the document holds. */
export const alwaysBadOpArb: fc.Arbitrary<unknown> = fc.oneof(
  malformedOpArb,
  fc.record({ kind: fc.constant("insert"), block: fc.record({ id: ghostIdArb, type: fc.constant("divider"), data: fc.constant({}) }), after: fc.constant(null) }),
  fc.tuple(fc.uuid(), invalidContentArb).map(([id, content]) => ({
    kind: "insert",
    block: { id: `fresh${id.replace(/-/g, "").slice(0, 12)}`, ...content },
    after: null,
  })),
  fc.tuple(blockIdArb, ghostIdArb).map(([id, ghost]) => ({ kind: "move", id, after: ghost })),
  ghostIdArb.map((id) => ({ kind: "update", id, data: {}, expectedV: 1 })),
  ghostIdArb.map((id) => ({ kind: "remove", id })),
)

/** Any op against `doc`: valid and invalid, existing and fresh ids, ghosts, stale and current revisions. */
export function opArb(doc: Doc): fc.Arbitrary<unknown> {
  const existing = doc.blocks
  const someId = existing.length > 0 ? fc.oneof(fc.constantFrom(...existing.map((b) => b.id)), blockIdArb) : blockIdArb
  const anchor = fc.oneof(
    { weight: 1, arbitrary: fc.constant(null) },
    { weight: 4, arbitrary: someId },
    { weight: 1, arbitrary: ghostIdArb },
  )
  const targeted: fc.Arbitrary<unknown>[] = []
  if (existing.length > 0) {
    const block = fc.constantFrom(...existing)
    const expectedV = (b: Block) =>
      fc.oneof(fc.constant(b.v), fc.integer({ min: 0, max: 8 }), fc.constant(undefined))
    targeted.push(
      block.chain((b) =>
        fc.record({ kind: fc.constant("update"), id: fc.constant(b.id), data: dataArbFor(b.type), expectedV: expectedV(b) }),
      ),
      block.chain((b) => fc.record({ kind: fc.constant("remove"), id: fc.constant(b.id), expectedV: expectedV(b) })),
      block.chain((b) => fc.record({ kind: fc.constant("move"), id: fc.constant(b.id), after: anchor })),
    )
  }
  return fc.oneof(
    { weight: 4, arbitrary: fc.record({ kind: fc.constant("insert"), block: fc.tuple(someId, contentInputArb).map(([id, c]) => ({ id, ...c })), after: anchor }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("insert"), block: fc.tuple(someId, invalidContentArb).map(([id, c]) => ({ id, ...c })), after: anchor }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("update"), id: someId, data: contentInputArb.map((c) => c.data), expectedV: fc.option(fc.nat(8), { nil: undefined }) }) },
    { weight: 1, arbitrary: alwaysBadOpArb },
    ...targeted.map((arbitrary) => ({ weight: 3, arbitrary })),
  )
}

export const actorArb = fc.constantFrom("agent" as const, "human" as const)

/** A document and one submission against it. */
export const docAndSubmissionArb = docArb.chain((doc) =>
  fc.record({
    doc: fc.constant(doc),
    submission: fc.record({
      opId: fc.uuid(),
      actor: actorArb,
      ops: fc.array(opArb(doc), { maxLength: 8 }) as fc.Arbitrary<Op[]>,
    }),
  }),
)

/** A document and a sequence of submissions, each generated against the original document. */
export const docAndSubmissionsArb = docArb.chain((doc) =>
  fc.record({
    doc: fc.constant(doc),
    submissions: fc.array(
      fc.record({
        opId: fc.constantFrom("op1", "op2", "op3", "op4", "op5", "op6", "op7", "op8"),
        actor: actorArb,
        ops: fc.array(opArb(doc), { maxLength: 6 }) as fc.Arbitrary<Op[]>,
      }),
      { maxLength: 10 },
    ),
  }),
)
