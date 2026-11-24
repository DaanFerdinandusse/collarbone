// Test helpers: a headless BlockNote editor (no view) with the real schema, plugin and mapping.
import { BlockNoteEditor } from "@blocknote/core"

import type { Registry } from "../blocks/registry"
import type { BlockContent } from "../doc/types"
import type { EditorWriter } from "./apply"
import { editorOptions } from "./editor-options"
import type { CollarboneEditor } from "./schema"

export function createHeadlessEditor(registry: Registry, blocks: readonly BlockContent[]): CollarboneEditor {
  return BlockNoteEditor.create(editorOptions(registry, blocks)) as unknown as CollarboneEditor
}

/** The editor as the programmatic writer sees it. */
export function writerOf(editor: CollarboneEditor): EditorWriter {
  return editor as unknown as EditorWriter
}
