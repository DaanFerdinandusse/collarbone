import { describe, expect, test } from "vitest"

import { ghostId, isGhostId, isValidBlockId, newBlockId, parseGhostId, stripGhosts } from "./ids"
import { blockText, documentOutline, documentTitle } from "./outline"
import type { Doc } from "./types"

describe("outline", () => {
  test("one line per block with id, type, revision, author and a short preview", () => {
    const doc: Doc = {
      id: "d",
      title: "Lisbon",
      seq: 3,
      blocks: [
        { id: "h1", type: "heading", data: { text: [{ type: "text", text: "Day 1", styles: {} }], level: 2 }, v: 2, by: "agent" },
        { id: "s1", type: "stay", data: { name: "Hotel Alfama", nights: 3, tags: ["river", ""] }, v: 1, by: "human" },
        { id: "p1", type: "paragraph", data: { text: [{ type: "text", text: "x".repeat(200), styles: {} }] }, v: 1, by: "agent" },
        { id: "d1", type: "divider", data: {}, v: 1, by: "agent" },
      ],
    }
    const lines = documentOutline(doc).split("\n")
    expect(lines[0]).toBe('doc "Lisbon" seq=3 blocks=4')
    expect(lines[1]).toBe("h1 [heading v2] Day 1")
    expect(lines[2]).toBe("s1 [stay v1 by person] Hotel Alfama · 3 · river")
    expect(lines[3].length).toBeLessThan(110)
    expect(lines[3].endsWith("…")).toBe(true)
    expect(lines[4]).toBe("d1 [divider v1]")
    expect(documentOutline({ ...doc, blocks: [] })).toContain("(empty document)")
  })

  test("blockText reads links and squashes whitespace", () => {
    expect(
      blockText({
        type: "quote",
        data: { text: [{ type: "text", text: "a \n b ", styles: {} }, { type: "link", href: "/x", content: [{ type: "text", text: "c", styles: {} }] }] },
      }),
    ).toBe("a b c")
  })
})

describe("ids", () => {
  test("ghost ids are deterministic and reserved", () => {
    const id = ghostId("toolu_01-ab", 2)
    expect(id).toBe("ghost-toolu_01-ab-2")
    expect(parseGhostId(id)).toEqual({ toolCallId: "toolu_01-ab", index: 2 })
    expect(isGhostId(id)).toBe(true)
    expect(isValidBlockId(id)).toBe(false)
    expect(stripGhosts([{ id }, { id: "a" }])).toEqual([{ id: "a" }])
    const none = [{ id: "a" }]
    expect(stripGhosts(none)).toBe(none)
  })

  test("minted block ids are valid and distinct", () => {
    const ids = Array.from({ length: 500 }, newBlockId)
    expect(ids.every(isValidBlockId)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe("documentTitle", () => {
  const text = (t: string) => ({ text: [{ type: "text", text: t, styles: {} }] })
  const block = (type: string, data: unknown) => ({ id: type, type, data, v: 1, by: "agent" as const })

  test("the document's own title wins; else the first heading or custom title field; else empty", () => {
    const blocks = [block("paragraph", text("An intro")), block("cover", { title: "  Lisbon  to Porto ", destination: "Portugal" }), block("heading", { ...text("Day 1"), level: 2 })]
    expect(documentTitle({ title: " Mine ", blocks })).toBe("Mine")
    expect(documentTitle({ title: "", blocks })).toBe("Lisbon to Porto")
    expect(documentTitle({ title: "", blocks: blocks.slice(2) })).toBe("Day 1")
    expect(documentTitle({ title: "", blocks: [block("paragraph", { text: [{ type: "text", text: "title", styles: {} }], title: "x" })] })).toBe("")
    expect(documentTitle({ title: "", blocks: [] })).toBe("")
  })

  test("a long title is cut at a word", () => {
    const title = documentTitle({ title: "", blocks: [block("cover", { title: "word ".repeat(30) + "end" })] })
    expect(title).toBe(`${Array.from({ length: 16 }, () => "word").join(" ")}…`)
  })
})
