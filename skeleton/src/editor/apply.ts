// Programmatic writes: bring the editor to the session's document (docs/architecture.md section 7).
//
// The difference is computed against what the editor holds now (diffDocs), so it is correct however
// many updates arrived in between, and it is applied in one transaction marked PROGRAMMATIC_META:
// the editor never reports it as the person's change, the lock filter lets it through, and it is
// kept out of the undo history. A block with unsent or in-flight edits (dirty) is never touched: the
// person's pending op settles it on the server, and the next update brings the server's version.

import type { Transaction } from "prosemirror-state"

import { diffDocs } from "../doc/diff"
import type { Block, BlockContent, BlockId, Op } from "../doc/types"
import { keepStoredForm, readEditorBlocks, toEditorBlock, type EditorBlock, type EditorBlockInput, type MappingRegistry } from "./mapping"
import { PROGRAMMATIC_META, workMeta, type WorkState } from "./work-plugin"

/** The part of the BlockNote editor programmatic writes use. */
export interface EditorWriter {
  readonly document: readonly EditorBlock[]
  getBlock(id: string): EditorBlock | undefined
  insertBlocks(blocks: EditorBlockInput[], reference: string, placement: "before" | "after"): unknown
  updateBlock(id: string, update: Omit<EditorBlockInput, "id">): unknown
  removeBlocks(ids: string[]): unknown
  transact<T>(callback: (tr: Transaction) => T): T
}

const opTarget = (op: Op): BlockId => (op.kind === "insert" ? op.block.id : op.id)

/** What the editor holds, as the session sees it: blocks it did not change keep their stored form. */
export function editorContent(editor: Pick<EditorWriter, "document">, stored: readonly BlockContent[]): BlockContent[] {
  const known = new Set(stored.map((block) => block.id))
  return keepStoredForm(readEditorBlocks(editor.document, known), stored)
}

/** The ops that bring the editor to `target`, leaving dirty blocks alone. */
export function editorOps(current: readonly BlockContent[], target: readonly BlockContent[], dirty: ReadonlySet<BlockId>): Op[] {
  return diffDocs(current, target).filter((op) => !dirty.has(opTarget(op)))
}

function place(editor: EditorWriter, block: EditorBlockInput, after: BlockId | null, known: ReadonlySet<string>): void {
  const blocks = editor.document
  if (after !== null && editor.getBlock(after)) {
    editor.insertBlocks([block], after, "after")
    return
  }
  // An anchor the editor does not hold (it never should): the block still lands, after the last known block.
  const lastKnown = after === null ? undefined : [...blocks].reverse().find((b) => known.has(b.id))
  if (lastKnown) editor.insertBlocks([block], lastKnown.id, "after")
  else editor.insertBlocks([block], blocks[0].id, "before")
}

/**
 * Applies the difference between the editor and `target` as one programmatic transaction, plus any
 * change to the agent-work decorations. Returns the ids of the blocks it inserted, moved or changed.
 */
export function applyToEditor(
  editor: EditorWriter,
  target: readonly Block[],
  dirty: ReadonlySet<BlockId>,
  registry: MappingRegistry,
  work?: Partial<WorkState>,
): BlockId[] {
  const known = new Set(target.map((block) => block.id))
  const ops = editorOps(editorContent(editor, target), target, dirty)
  if (ops.length === 0 && !work) return []
  const byId = new Map(target.map((block) => [block.id, block]))
  const touched: BlockId[] = []
  editor.transact((tr) => {
    tr.setMeta(PROGRAMMATIC_META, true)
    tr.setMeta("addToHistory", false)
    if (work) workMeta(tr, work)
    for (const op of ops) {
      switch (op.kind) {
        case "remove":
          if (editor.getBlock(op.id)) editor.removeBlocks([op.id])
          break
        case "insert":
          place(editor, toEditorBlock(op.block, registry), op.after, known)
          touched.push(op.block.id)
          break
        case "move": {
          const block = byId.get(op.id)
          if (!block) break
          if (editor.getBlock(op.id)) editor.removeBlocks([op.id])
          place(editor, toEditorBlock(block, registry), op.after, known)
          touched.push(op.id)
          break
        }
        case "update": {
          const block = byId.get(op.id)
          if (!block || !editor.getBlock(op.id)) break
          const { id: _id, ...update } = toEditorBlock(block, registry)
          editor.updateBlock(op.id, update)
          touched.push(op.id)
          break
        }
      }
    }
  })
  return touched
}

/** Changes only the agent-work decorations (no document change), as a programmatic transaction. */
export function setWork(editor: Pick<EditorWriter, "transact">, work: Partial<WorkState>): void {
  editor.transact((tr) => {
    tr.setMeta(PROGRAMMATIC_META, true)
    workMeta(tr, work)
  })
}
