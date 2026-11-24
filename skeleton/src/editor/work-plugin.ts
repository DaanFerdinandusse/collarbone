// The editor's view of the agent's work, as one ProseMirror plugin (docs/architecture.md sections 6, 7):
//
//   locks     a transaction filter rejects the person's changes to a block the agent is writing; the
//             block wears the active ring and the "Agent is writing" chip (decorations);
//   flat      the person cannot nest blocks (Tab, a nested paste): the document is a flat list;
//   ghosts    placeholder cards are WIDGET decorations at their anchor. They are not nodes, so they are
//             never in the editor's document, its undo history, a copy or a save (promise 2);
//   settling  a block that just replaced its ghosts wears the settle animation for a moment.
//
// Programmatic writes (agent ops, server state) carry PROGRAMMATIC_META and pass every filter.

import type { Node as PmNode } from "prosemirror-model"
import { Plugin, PluginKey, type EditorState, type Transaction } from "prosemirror-state"
import { Decoration, DecorationSet } from "prosemirror-view"

export const PROGRAMMATIC_META = "collarbone:programmatic"

/** Where one group of ghosts (one tool call) is drawn: after `anchor`, or at the top when null. */
export interface GhostSlot {
  key: string
  anchor: string | null
  host: HTMLElement
}

export interface WorkState {
  locked: ReadonlySet<string>
  settling: ReadonlySet<string>
  ghosts: readonly GhostSlot[]
}

interface PluginValue extends WorkState {
  decorations: DecorationSet
}

export const workPluginKey = new PluginKey<PluginValue>("collarbone-work")

const EMPTY: WorkState = { locked: new Set(), settling: new Set(), ghosts: [] }

export function isProgrammatic(tr: Transaction): boolean {
  if (tr.getMeta(PROGRAMMATIC_META) === true) return true
  const root = tr.getMeta("appendedTransaction") as Transaction | undefined
  return root?.getMeta(PROGRAMMATIC_META) === true
}

/** Each top-level block's position and end, by id. */
function blockRanges(doc: PmNode): Map<string, { from: number; to: number }> {
  const ranges = new Map<string, { from: number; to: number }>()
  doc.descendants((node, pos) => {
    if (node.type.name !== "blockContainer") return true
    if (typeof node.attrs.id === "string") ranges.set(node.attrs.id, { from: pos, to: pos + node.nodeSize })
    return false
  })
  return ranges
}

function touchesLocked(tr: Transaction, locked: ReadonlySet<string>): boolean {
  return tr.steps.some((step, index) => {
    const ranges = [...blockRanges(tr.docs[index]).entries()].filter(([id]) => locked.has(id)).map(([, range]) => range)
    if (ranges.length === 0) return false
    let hit = false
    const inside = (pos: number) => ranges.some(({ from, to }) => pos > from && pos < to)
    step.getMap().forEach((oldStart, oldEnd) => {
      if (ranges.some(({ from, to }) => oldStart < to && oldEnd > from) || inside(oldStart)) hit = true
    })
    // Attribute steps have an empty map; they name their position instead.
    const pos = (step.toJSON() as { pos?: unknown }).pos
    return hit || (typeof pos === "number" && ranges.some(({ from, to }) => pos >= from && pos < to))
  })
}

/** True when some block holds child blocks (BlockNote's nesting). */
export function hasNesting(doc: PmNode): boolean {
  let nested = false
  doc.firstChild?.forEach((container) => {
    if (container.childCount > 1) nested = true
  })
  return nested
}

function chip(): HTMLElement {
  const el = document.createElement("span")
  el.className = "cb-writing-chip"
  el.setAttribute("role", "status")
  const dot = document.createElement("span")
  dot.className = "cb-writing-dot"
  dot.setAttribute("aria-hidden", "true")
  el.append(dot, "Agent is writing")
  return el
}

function buildDecorations(doc: PmNode, work: WorkState): DecorationSet {
  const ranges = blockRanges(doc)
  const decorations: Decoration[] = []
  for (const id of work.locked) {
    const range = ranges.get(id)
    if (!range) continue
    decorations.push(Decoration.node(range.from, range.to, { "data-agent-active": "" }))
    decorations.push(Decoration.widget(range.from + 1, chip, { key: `chip-${id}`, side: -1, ignoreSelection: true }))
  }
  for (const id of work.settling) {
    const range = ranges.get(id)
    if (range) decorations.push(Decoration.node(range.from, range.to, { "data-ghost": "settling", "data-ghost-skeleton": "" }))
  }
  const group = doc.firstChild
  const top = 1
  const end = group ? group.nodeSize - 1 : 1
  work.ghosts.forEach((slot, index) => {
    const pos = slot.anchor === null ? top : (ranges.get(slot.anchor)?.to ?? end)
    decorations.push(
      Decoration.widget(pos, () => slot.host, {
        key: `ghosts-${slot.key}`,
        side: index + 1,
        ignoreSelection: true,
        stopEvent: () => true,
      }),
    )
  })
  return DecorationSet.create(doc, decorations)
}

/** True when the range touches a locked block (the person's selection, before a key lands). */
function lockedAt(state: EditorState, from: number, to: number): boolean {
  const { locked } = workPluginKey.getState(state) ?? EMPTY
  if (locked.size === 0) return false
  const ranges = blockRanges(state.doc)
  return [...locked].some((id) => {
    const range = ranges.get(id)
    return range !== undefined && from < range.to && to > range.from
  })
}

const selectionLocked = (state: EditorState) => lockedAt(state, state.selection.from, state.selection.to)

const EDITING_KEYS = new Set(["Backspace", "Delete", "Enter"])
const isEditingKey = (event: KeyboardEvent) =>
  EDITING_KEYS.has(event.key) || (event.key.length === 1 && !event.metaKey && !event.ctrlKey) ||
  ((event.metaKey || event.ctrlKey) && (event.key === "x" || event.key === "v"))

export function createWorkPlugin(): Plugin<PluginValue> {
  return new Plugin<PluginValue>({
    key: workPluginKey,
    state: {
      init: (_config, state) => ({ ...EMPTY, decorations: buildDecorations(state.doc, EMPTY) }),
      apply: (tr, value, _old, state) => {
        const meta = tr.getMeta(workPluginKey) as Partial<WorkState> | undefined
        if (!meta && !tr.docChanged) return value
        const next: WorkState = { locked: value.locked, settling: value.settling, ghosts: value.ghosts, ...meta }
        return { ...next, decorations: buildDecorations(state.doc, next) }
      },
    },
    filterTransaction: (tr: Transaction, state: EditorState) => {
      if (!tr.docChanged || isProgrammatic(tr)) return true
      const { locked } = workPluginKey.getState(state) ?? EMPTY
      if (locked.size > 0 && touchesLocked(tr, locked)) return false
      return !hasNesting(tr.doc) || hasNesting(tr.before)
    },
    // The filter above is the guarantee; these stop the keystroke before the browser changes the DOM,
    // so a refused edit never flickers into a locked block.
    props: {
      decorations: (state) => workPluginKey.getState(state)?.decorations,
      handleTextInput: (view, from, to) => lockedAt(view.state, from, to),
      handleKeyDown: (view, event) => isEditingKey(event) && selectionLocked(view.state),
      handlePaste: (view) => selectionLocked(view.state),
      handleDOMEvents: {
        beforeinput: (view, event) => {
          if (!selectionLocked(view.state)) return false
          event.preventDefault()
          return true
        },
        cut: (view, event) => {
          if (!selectionLocked(view.state)) return false
          event.preventDefault()
          return true
        },
      },
    },
  })
}

export function workMeta(tr: Transaction, work: Partial<WorkState>): Transaction {
  return tr.setMeta(workPluginKey, work)
}
