// The options every Collarbone editor is created with, shared by <DocumentEditor /> and the tests that
// drive a headless editor.

import { createExtension, type BlockNoteEditorOptions, type BlockSchema, type InlineContentSchema, type StyleSchema } from "@blocknote/core"

import { en } from "@blocknote/core/locales"

import type { Registry } from "../blocks/registry"
import type { BlockContent } from "../doc/types"
import { toEditorBlock } from "./mapping"
import { createEditorSchema } from "./schema"
import { createWorkPlugin } from "./work-plugin"

type Options = Partial<BlockNoteEditorOptions<BlockSchema, InlineContentSchema, StyleSchema>>

const workExtension = createExtension(() => ({ key: "collarboneWork", prosemirrorPlugins: [createWorkPlugin()] }))

export function editorOptions(registry: Registry, blocks: readonly BlockContent[]): Options {
  return {
    schema: createEditorSchema(registry) as unknown as Options["schema"],
    // An empty document must be seeded with undefined; BlockNote refuses [].
    initialContent: blocks.length > 0 ? (blocks.map((block) => toEditorBlock(block, registry)) as Options["initialContent"]) : undefined,
    extensions: [workExtension()],
    // BlockNote's own colours are off: the document styles come from the app's stylesheets.
    defaultStyles: false,
    dictionary: {
      ...en,
      placeholders: { ...en.placeholders, default: "Write, or type / for a block", emptyDocument: "Write, or type / for a block" },
    },
  }
}
