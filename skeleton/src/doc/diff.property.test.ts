import fc from "fast-check"
import { describe, expect, test } from "vitest"

import { diffDocs } from "./diff"
import { sameContent } from "./equal"
import { stripGhosts } from "./ids"
import { applyOps } from "./ops"
import { contentInputArb, dataArbFor, docArb, parsed } from "./test-support/arbitraries"
import { testRegistry } from "./test-support/registry"
import type { Block, BlockContent, Doc } from "./types"

/** A baseline and an edited copy: reordered, some removed, some changed, some retyped, new blocks and ghosts. */
const editedArb = docArb.chain((base) =>
  fc
    .tuple(
      fc.shuffledSubarray(base.blocks),
      fc.array(
        contentInputArb.map((c) => ({ type: c.type, data: parsed(c.type, c.data) })),
        { maxLength: 4 },
      ),
      fc.array(fc.nat(), { maxLength: 4 }),
      fc.array(fc.nat(), { maxLength: 3 }),
    )
    .chain(([kept, added, addAt, ghostAt]) =>
      fc
        .tuple(
          ...kept.map((block) =>
            fc.oneof(
              { weight: 3, arbitrary: fc.constant<BlockContent>(block) },
              { weight: 2, arbitrary: dataArbFor(block.type).map((d): BlockContent => ({ ...block, data: parsed(block.type, d) })) },
              { weight: 1, arbitrary: contentInputArb.map((c): BlockContent => ({ id: block.id, type: c.type, data: parsed(c.type, c.data) })) },
            ),
          ),
        )
        .map((edited) => {
          const current: BlockContent[] = [...edited]
          added.forEach((content, i) => current.splice(addAt[i] % (current.length + 1), 0, { id: `new${i}`, ...content }))
          ghostAt.forEach((at, i) =>
            current.splice(at % (current.length + 1), 0, { id: `ghost-call${i}-0`, type: "paragraph", data: { text: [] } }),
          )
          return { base, current }
        }),
    ),
)

// Feature: editing-together, Property 3: Diffing a document against itself yields no operations
test("diffing a document against itself yields no operations", () => {
  fc.assert(
    fc.property(docArb, (doc) => {
      expect(diffDocs(doc, doc)).toEqual([])
      // A structurally equal copy (as after a JSON round trip) is the same document too.
      expect(diffDocs(doc, JSON.parse(JSON.stringify(doc)) as Doc)).toEqual([])
    }),
    { numRuns: 300 },
  )
})

// Feature: editing-together, Property 4: Applying a diff reproduces the target document
test("applying a diff reproduces the target document", () => {
  fc.assert(
    fc.property(editedArb, ({ base, current }) => {
      const ops = diffDocs(base, current)
      const result = applyOps(base, { opId: "h", actor: "human", ops }, testRegistry)
      expect(result.rejected).toEqual([])
      expect(sameContent(result.doc.blocks, stripGhosts(current))).toBe(true)

      // Minimal: removes and inserts only where needed, and never more moves than kept blocks.
      const target = stripGhosts(current)
      const baseType = new Map(base.blocks.map((b) => [b.id, b.type]))
      const retyped = target.filter((b) => baseType.has(b.id) && baseType.get(b.id) !== b.type).length
      const fresh = target.filter((b) => !baseType.has(b.id)).length
      const dropped = base.blocks.filter((b) => !target.some((t) => t.id === b.id)).length
      expect(ops.filter((op) => op.kind === "remove")).toHaveLength(dropped + retyped)
      expect(ops.filter((op) => op.kind === "insert")).toHaveLength(fresh + retyped)
      expect(ops.some((op) => "id" in op && op.id.startsWith("ghost-"))).toBe(false)
    }),
    { numRuns: 300 },
  )
})

describe("diffDocs", () => {
  const p = (id: string, text = id): Block => ({ id, type: "paragraph", data: { text: [{ type: "text", text, styles: {} }] }, v: 1, by: "agent" })

  test("moving one block is one move", () => {
    const base = [p("a"), p("b"), p("c"), p("d")]
    expect(diffDocs(base, [p("b"), p("c"), p("a"), p("d")])).toEqual([{ kind: "move", id: "a", after: "c" }])
    expect(diffDocs(base, [p("d"), p("a"), p("b"), p("c")])).toEqual([{ kind: "move", id: "d", after: null }])
  })

  test("a text change is one update, a retype is remove + insert in place", () => {
    const base = [p("a"), p("b")]
    expect(diffDocs(base, [p("a", "A!"), p("b")])).toEqual([
      { kind: "update", id: "a", data: { text: [{ type: "text", text: "A!", styles: {} }] } },
    ])
    const heading = { id: "b", type: "heading", data: { text: [], level: 2 } }
    expect(diffDocs(base, [p("a"), heading])).toEqual([
      { kind: "remove", id: "b" },
      { kind: "insert", block: heading, after: "a" },
    ])
  })
})
