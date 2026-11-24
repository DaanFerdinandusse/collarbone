import fc from "fast-check"
import { describe, expect, test } from "vitest"

import { jsonEqual } from "../doc/equal"
import { docArb } from "../doc/test-support/arbitraries"
import { testRegistry } from "../doc/test-support/registry"
import type { BlockContent } from "../doc/types"
import { editorContent, editorOps } from "./apply"
import { canonicalContent, fromEditorBlock, readEditorBlocks, UNSUPPORTED_TYPE, type EditorBlock } from "./mapping"
import { createHeadlessEditor, writerOf } from "./test-support"

const bold = { type: "text", text: "Bold", styles: { bold: true } } as const
const allMarks = { type: "text", text: "four marks", styles: { bold: true, italic: true, underline: true, strike: true } } as const
const code = { type: "text", text: "code()", styles: { code: true } } as const
const link = { type: "link", href: "https://example.com/a", content: [{ type: "text", text: "a link", styles: { italic: true } }] } as const

const EVERY_TYPE: BlockContent[] = [
  { id: "h1", type: "heading", data: { text: [{ type: "text", text: "Title", styles: {} }], level: 1 } },
  { id: "h2", type: "heading", data: { text: [bold], level: 2 } },
  { id: "h3", type: "heading", data: { text: [{ type: "text", text: "Small", styles: {} }], level: 3 } },
  { id: "p1", type: "paragraph", data: { text: [{ type: "text", text: "Plain ", styles: {} }, bold, link, allMarks, code] } },
  { id: "p2", type: "paragraph", data: { text: [] } },
  { id: "b1", type: "bullet", data: { text: [{ type: "text", text: "One", styles: {} }] } },
  { id: "n1", type: "numbered", data: { text: [{ type: "text", text: "First", styles: { underline: true } }] } },
  { id: "q1", type: "quote", data: { text: [{ type: "text", text: "Said", styles: { italic: true } }] } },
  { id: "d1", type: "divider", data: {} },
  { id: "s1", type: "stay", data: { name: "Hotel Alfama", nights: 3, note: "River view" } },
  { id: "t1", type: "tip", data: { text: "Go early.", tags: ["a"] } },
  { id: "u1", type: "hotel", data: { name: "A type this app does not know" } },
]

describe("BlockNote <-> BlockContent", () => {
  test("every text block type, marks, links, custom and unknown blocks survive a round trip through the editor", () => {
    const editor = createHeadlessEditor(testRegistry, EVERY_TYPE)
    const known = new Set(EVERY_TYPE.map((block) => block.id))
    expect(readEditorBlocks(editor.document, known)).toEqual(EVERY_TYPE)
  })

  test("the editor fills in default props; reading drops them, so loading creates no op", () => {
    const editor = createHeadlessEditor(testRegistry, EVERY_TYPE)
    const paragraph = editor.document.find((block) => block.id === "p1") as unknown as EditorBlock
    expect(paragraph.props).toMatchObject({ textColor: "default", backgroundColor: "default", textAlignment: "left" })
    expect(editorOps(editorContent(writerOf(editor), EVERY_TYPE), EVERY_TYPE, new Set())).toEqual([])
  })

  test("reading normalises what BlockNote may add: colours, alignment, levels above 3, list start, false marks", () => {
    const block = (type: string, props: Record<string, unknown>, content: unknown): EditorBlock => ({ id: "x", type, props, content, children: [] })
    const run = { type: "text", text: "a", styles: { bold: false, italic: true, textColor: "red" } }
    expect(fromEditorBlock(block("heading", { level: 5, textColor: "red", isToggleable: true }, [run]))).toEqual({
      id: "x",
      type: "heading",
      data: { text: [{ type: "text", text: "a", styles: { italic: true } }], level: 2 },
    })
    expect(fromEditorBlock(block("numberedListItem", { start: 3, textAlignment: "center" }, [run]))).toEqual({
      id: "x",
      type: "numbered",
      data: { text: [{ type: "text", text: "a", styles: { italic: true } }] },
    })
  })

  test("code excludes the other marks in the editor: stored combinations load (code wins, a link wins over code) and create no op", () => {
    const stored: BlockContent[] = [
      {
        id: "a",
        type: "paragraph",
        data: {
          text: [
            { type: "text", text: "x", styles: { code: true, bold: true } },
            { type: "link", href: "#top", content: [{ type: "text", text: "y", styles: { code: true, italic: true } }] },
          ],
        },
      },
    ]
    const editor = createHeadlessEditor(testRegistry, stored)
    expect(readEditorBlocks(editor.document, new Set(["a"]))[0].data).toEqual({
      text: [
        { type: "text", text: "x", styles: { code: true } },
        { type: "link", href: "#top", content: [{ type: "text", text: "y", styles: { italic: true } }] },
      ],
    })
    expect(editorOps(editorContent(writerOf(editor), stored), stored, new Set())).toEqual([])
  })

  test("a custom block keeps its data in one JSON prop; an unknown type keeps its type and data", () => {
    const editor = createHeadlessEditor(testRegistry, EVERY_TYPE)
    const stay = editor.document.find((block) => block.id === "s1") as unknown as EditorBlock
    expect(stay.type).toBe("stay")
    expect(JSON.parse(String(stay.props.data))).toEqual({ name: "Hotel Alfama", nights: 3, note: "River view" })
    const unknown = editor.document.find((block) => block.id === "u1") as unknown as EditorBlock
    expect(unknown.type).toBe(UNSUPPORTED_TYPE)
    expect(fromEditorBlock(unknown)).toEqual(EVERY_TYPE.at(-1))
  })

  test("an empty paragraph the session does not know (the trailing line) is not reported; a known one is", () => {
    const editor = createHeadlessEditor(testRegistry, [])
    expect(editor.document).toHaveLength(1)
    expect(readEditorBlocks(editor.document, new Set())).toEqual([])
    const id = editor.document[0].id
    expect(readEditorBlocks(editor.document, new Set([id]))).toEqual([{ id, type: "paragraph", data: { text: [] } }])
  })

  test("a nested block is read as following its parent: the document stays flat", () => {
    const child: EditorBlock = { id: "c", type: "paragraph", props: {}, content: [{ type: "text", text: "child", styles: {} }], children: [] }
    const parent: EditorBlock = { id: "p", type: "bulletListItem", props: {}, content: [], children: [child] }
    expect(readEditorBlocks([parent], new Set(["p"])).map((block) => block.id)).toEqual(["p", "c"])
  })

  test("agent text in a non-canonical form (split runs, empty runs, a plain string) creates no op once loaded", () => {
    const stored: BlockContent[] = [
      { id: "a", type: "paragraph", data: { text: [{ type: "text", text: "Hel", styles: {} }, { type: "text", text: "", styles: { bold: true } }, { type: "text", text: "lo", styles: {} }] } },
      { id: "b", type: "quote", data: { text: "as a string" } },
    ]
    const editor = createHeadlessEditor(testRegistry, stored)
    const content = editorContent(writerOf(editor), stored)
    expect(content).toEqual(stored)
    expect(editorOps(content, stored, new Set())).toEqual([])
  })

  test("any stored document round-trips through the editor in canonical form and diffs to nothing", () => {
    fc.assert(
      fc.property(docArb, (doc) => {
        const editor = createHeadlessEditor(testRegistry, doc.blocks)
        const known = new Set(doc.blocks.map((block) => block.id))
        const read = readEditorBlocks(editor.document, known)
        const expected = doc.blocks.map((block) => canonicalContent({ id: block.id, type: block.type, data: block.data }))
        expect(read.length).toBe(expected.length)
        read.forEach((block, i) => expect(jsonEqual(block, expected[i])).toBe(true))
        expect(editorOps(editorContent(writerOf(editor), doc.blocks), doc.blocks, new Set())).toEqual([])
      }),
      { numRuns: 150 },
    )
  })
})
