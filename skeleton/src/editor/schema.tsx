"use client"

// The BlockNote schema, derived from the registry: the text blocks are BlockNote's own blocks
// (headings limited to levels 1 to 3, no toggles), each custom block is a React block with one string
// prop `data`, and one placeholder block keeps blocks of unknown types. Only the five supported marks
// exist, so colours can be neither set nor pasted. No tables, media, code or checklists.

import {
  BlockNoteEditor,
  BlockNoteSchema,
  createHeadingBlockSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
  type BlockSpec,
} from "@blocknote/core"
import { createReactBlockSpec } from "@blocknote/react"

import type { BlockEntry, Registry } from "../blocks/registry"
import { CustomBlockView, UnsupportedBlockView, type BlockWriter } from "./custom-block"
import { UNSUPPORTED_TYPE } from "./mapping"

/**
 * The editor as the menus and the components see it. Its real schema is built at runtime from the
 * registry, so the static type is BlockNote's default one; block content goes through mapping.ts.
 */
export type CollarboneEditor = BlockNoteEditor

const DATA_PROPS = { data: { default: "{}" } } as const

function writerOf(editor: unknown): BlockWriter {
  return editor as BlockWriter
}

function customSpec(entry: BlockEntry) {
  return createReactBlockSpec(
    { type: entry.type, propSchema: DATA_PROPS, content: "none" },
    { render: ({ block, editor }) => <CustomBlockView entry={entry} block={block} writer={writerOf(editor)} /> },
  )()
}

const unsupportedSpec = createReactBlockSpec(
  { type: UNSUPPORTED_TYPE, propSchema: { blockType: { default: "" }, data: { default: "null" } }, content: "none" },
  { render: ({ block }) => <UnsupportedBlockView blockType={block.props.blockType} /> },
)

export function createEditorSchema(registry: Registry) {
  const { paragraph, bulletListItem, numberedListItem, quote, divider } = defaultBlockSpecs
  const { bold, italic, underline, strike, code } = defaultStyleSpecs
  const custom: Record<string, BlockSpec> = {}
  for (const entry of registry.entries) if (entry.kind === "custom") custom[entry.type] = customSpec(entry) as BlockSpec
  return BlockNoteSchema.create({
    blockSpecs: {
      paragraph,
      heading: createHeadingBlockSpec({ levels: [1, 2, 3], allowToggleHeadings: false }),
      bulletListItem,
      numberedListItem,
      quote,
      divider,
      [UNSUPPORTED_TYPE]: unsupportedSpec(),
      ...custom,
    },
    inlineContentSpecs: defaultInlineContentSpecs,
    styleSpecs: { bold, italic, underline, strike, code },
  })
}
