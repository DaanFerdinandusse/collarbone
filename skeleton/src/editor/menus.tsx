"use client"

// The editor's menus offer exactly the registry's blocks and the supported marks: no colours, no
// alignment, no nesting, no tables or media. The slash menu inserts a custom block with its "minimal"
// fixture; the side menu's handle menu only deletes.

import {
  insertOrUpdateBlockForSlashMenu,
  type DefaultBlockSchema,
  type DefaultInlineContentSchema,
  type DefaultStyleSchema,
  type PartialBlock,
} from "@blocknote/core"
import {
  BasicTextStyleButton,
  BlockTypeSelect,
  blockTypeSelectItems,
  CreateLinkButton,
  DragHandleMenu,
  FormattingToolbar,
  RemoveBlockItem,
  SideMenu,
  useBlockNoteEditor,
  type DefaultReactSuggestionItem,
  type SideMenuProps,
} from "@blocknote/react"
import { Heading1, Heading2, Heading3, LayoutTemplate, List, ListOrdered, Minus, Pilcrow, Quote } from "lucide-react"
import type { ReactElement } from "react"

import type { Registry } from "../blocks/registry"
import type { CollarboneEditor } from "./schema"

type Insert = PartialBlock<DefaultBlockSchema, DefaultInlineContentSchema, DefaultStyleSchema>

interface TextItem {
  title: string
  block: Insert
  icon: ReactElement
  aliases: string[]
}

const TEXT_ITEMS: Record<string, TextItem[]> = {
  paragraph: [{ title: "Paragraph", block: { type: "paragraph" }, icon: <Pilcrow />, aliases: ["text", "p"] }],
  heading: [
    { title: "Heading 1", block: { type: "heading", props: { level: 1 } }, icon: <Heading1 />, aliases: ["h1", "title"] },
    { title: "Heading 2", block: { type: "heading", props: { level: 2 } }, icon: <Heading2 />, aliases: ["h2", "heading"] },
    { title: "Heading 3", block: { type: "heading", props: { level: 3 } }, icon: <Heading3 />, aliases: ["h3", "subheading"] },
  ],
  bullet: [{ title: "Bulleted list", block: { type: "bulletListItem" }, icon: <List />, aliases: ["ul", "bullet", "list"] }],
  numbered: [{ title: "Numbered list", block: { type: "numberedListItem" }, icon: <ListOrdered />, aliases: ["ol", "numbered", "1."] }],
  quote: [{ title: "Quote", block: { type: "quote" }, icon: <Quote />, aliases: ["blockquote", "citation"] }],
  divider: [{ title: "Divider", block: { type: "divider" }, icon: <Minus />, aliases: ["hr", "rule", "line"] }],
}

const SUBTEXT_MAX = 72

function shorten(text: string): string {
  const first = text.split(/(?<=\.)\s/)[0]
  return first.length <= SUBTEXT_MAX ? first : `${first.slice(0, SUBTEXT_MAX - 1).trimEnd()}…`
}

export function slashMenuItems(editor: CollarboneEditor, registry: Registry): DefaultReactSuggestionItem[] {
  const insert = (block: Insert) => () => insertOrUpdateBlockForSlashMenu(editor, block)
  return registry.entries.flatMap((entry): DefaultReactSuggestionItem[] => {
    if (entry.kind === "text") {
      return (TEXT_ITEMS[entry.type] ?? []).map((item) => ({
        title: item.title,
        icon: item.icon,
        aliases: item.aliases,
        group: "Text",
        onItemClick: insert(item.block),
      }))
    }
    const minimal = entry.definition ? registry.validate(entry.type, entry.definition.fixtures.minimal) : null
    if (!minimal?.ok) return []
    return [
      {
        title: entry.title,
        subtext: shorten(entry.agent.whenToUse),
        icon: <LayoutTemplate />,
        aliases: [entry.type],
        group: "Blocks",
        // The custom type is not in BlockNote's static schema type; the editor's runtime schema has it.
        onItemClick: insert({ type: entry.type, props: { data: JSON.stringify(minimal.data) } } as unknown as Insert),
      },
    ]
  })
}

function DeleteOnlyMenu() {
  return (
    <DragHandleMenu>
      <RemoveBlockItem>Delete</RemoveBlockItem>
    </DragHandleMenu>
  )
}

export function CollarboneSideMenu(props: SideMenuProps) {
  return <SideMenu {...props} dragHandleMenu={DeleteOnlyMenu} />
}

const TEXT_EDITOR_TYPES = new Set(["paragraph", "heading", "bulletListItem", "numberedListItem", "quote"])

export function CollarboneToolbar() {
  const editor = useBlockNoteEditor()
  const items = blockTypeSelectItems(editor).filter(
    (item) => TEXT_EDITOR_TYPES.has(item.type) && !item.props?.isToggleable && (item.type !== "heading" || Number(item.props?.level ?? 1) <= 3),
  )
  return (
    <FormattingToolbar>
      <BlockTypeSelect key="type" items={items} />
      <BasicTextStyleButton key="bold" basicTextStyle="bold" />
      <BasicTextStyleButton key="italic" basicTextStyle="italic" />
      <BasicTextStyleButton key="underline" basicTextStyle="underline" />
      <BasicTextStyleButton key="strike" basicTextStyle="strike" />
      <BasicTextStyleButton key="code" basicTextStyle="code" />
      <CreateLinkButton key="link" />
    </FormattingToolbar>
  )
}
