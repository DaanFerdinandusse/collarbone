// The work plugin on the editor's real ProseMirror schema and document. A headless BlockNote editor
// installs its plugins only when mounted, so the plugin runs here in a plain EditorState.
import type { Node as PmNode } from "prosemirror-model"
import { EditorState, type Transaction } from "prosemirror-state"
import { describe, expect, test } from "vitest"

import { testRegistry } from "../doc/test-support/registry"
import type { Block } from "../doc/types"
import { createHeadlessEditor } from "./test-support"
import { createWorkPlugin, hasNesting, PROGRAMMATIC_META, workMeta, workPluginKey, type WorkState } from "./work-plugin"

const text = (s: string) => ({ text: [{ type: "text", text: s, styles: {} }] })
const blocks: Block[] = [
  { id: "p1", type: "paragraph", data: text("Locked"), v: 1, by: "agent" },
  { id: "p2", type: "paragraph", data: text("Free"), v: 1, by: "agent" },
  { id: "s1", type: "stay", data: { name: "Hotel", nights: 2 }, v: 1, by: "agent" },
]

function setup(work: Partial<WorkState>) {
  const doc = createHeadlessEditor(testRegistry, blocks).prosemirrorState.doc
  const state = EditorState.create({ doc, plugins: [createWorkPlugin()] })
  return state.apply(workMeta(state.tr.setMeta(PROGRAMMATIC_META, true), work))
}

function rangeOf(doc: PmNode, id: string): { from: number; to: number } {
  let range = { from: -1, to: -1 }
  doc.descendants((node, pos) => {
    if (node.type.name === "blockContainer" && node.attrs.id === id) range = { from: pos, to: pos + node.nodeSize }
    return node.type.name !== "blockContainer"
  })
  return range
}

/** True when the state accepted the transaction (applyTransaction runs the filters). */
const accepts = (state: EditorState, tr: Transaction) => state.applyTransaction(tr).state !== state

describe("locks", () => {
  const state = setup({ locked: new Set(["p1", "s1"]) })
  const p1 = rangeOf(state.doc, "p1")
  const p2 = rangeOf(state.doc, "p2")
  const s1 = rangeOf(state.doc, "s1")

  test("the person's typing into, or deleting, a locked block is refused", () => {
    expect(accepts(state, state.tr.insertText("X", p1.from + 3))).toBe(false)
    expect(accepts(state, state.tr.delete(p1.from + 3, p1.from + 5))).toBe(false)
    expect(accepts(state, state.tr.delete(p1.from, p1.to))).toBe(false)
    // A custom block's prop change (setNodeMarkup on its content node).
    const content = state.doc.nodeAt(s1.from + 1) as PmNode
    expect(accepts(state, state.tr.setNodeMarkup(s1.from + 1, undefined, { ...content.attrs, data: "{}" }))).toBe(false)
  })

  test("other blocks stay editable, an insert between blocks lands, and programmatic writes pass", () => {
    expect(accepts(state, state.tr.insertText("X", p2.from + 3))).toBe(true)
    expect(accepts(state, state.tr.insert(p2.from, state.doc.nodeAt(p2.from) as PmNode))).toBe(true)
    expect(accepts(state, state.tr.insertText("X", p1.from + 3).setMeta(PROGRAMMATIC_META, true))).toBe(true)
  })

  test("a locked block wears the ring and the chip", () => {
    const decorations = workPluginKey.getState(state)?.decorations.find() ?? []
    expect(decorations.filter((d) => d.from === p1.from && d.to === p1.to)).toHaveLength(1)
    expect(decorations.some((d) => d.spec.key === "chip-p1")).toBe(true)
  })
})

test("the person cannot nest blocks: the document stays flat", () => {
  const state = setup({})
  const p1 = rangeOf(state.doc, "p1")
  const p2 = rangeOf(state.doc, "p2")
  const first = state.doc.nodeAt(p1.from) as PmNode
  const second = state.doc.nodeAt(p2.from) as PmNode
  const nested = first.type.create(first.attrs, [first.firstChild as PmNode, state.schema.nodes.blockGroup.create(null, [second])])
  const tr = state.tr.replaceWith(p1.from, p2.to, nested)
  expect(hasNesting(tr.doc)).toBe(true)
  expect(accepts(state, tr)).toBe(false)
})

// Why ghosts are widget decorations and not reserved-id blocks: they are drawn at their anchor but are
// not nodes, so nothing that reads the document (the save path, undo, copy) can ever see one.
test("ghosts are widgets at their anchor, never nodes of the editor's document", () => {
  const host = {} as HTMLElement
  const state = setup({ ghosts: [{ key: "call-1", anchor: "p2", host }, { key: "call-2", anchor: null, host }] })
  const ids: string[] = []
  state.doc.descendants((node) => {
    if (node.type.name === "blockContainer") ids.push(String(node.attrs.id))
  })
  expect(ids).toEqual(["p1", "p2", "s1"])
  const widgets = workPluginKey.getState(state)?.decorations.find(undefined, undefined, (spec) => String(spec.key).startsWith("ghosts-")) ?? []
  expect(widgets.map((w) => [w.spec.key, w.from]).sort()).toEqual(
    [
      ["ghosts-call-1", rangeOf(state.doc, "p2").to],
      ["ghosts-call-2", 1],
    ].sort(),
  )
})
