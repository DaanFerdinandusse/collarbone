// BlockNote blocks <-> Collarbone BlockContent (docs/architecture.md sections 5 and 7).
//
// Text blocks map one to one onto BlockNote's built-in blocks; a text block's `text` is BlockNote's
// inline `content`. A custom block keeps its whole data in one string prop, `data` (JSON). A block of
// a type the registry does not know is kept in a placeholder block so it is shown and never dropped.
//
// Reading normalises what BlockNote fills in by itself (textColor, backgroundColor, textAlignment,
// heading levels beyond 3, toggles, a numbered list's start, false marks), so a block the person did
// not touch reads back exactly as stored and creates no op.

import { jsonEqual } from "../doc/equal"
import type { InlineContent, StyledText, TextStyles } from "../doc/text"
import type { BlockContent } from "../doc/types"

/** The editor block type that holds a block of an unregistered type (never a registry type: it has a "_"). */
export const UNSUPPORTED_TYPE = "collarbone_unsupported"

/** Collarbone text block type -> BlockNote block type. */
export const TEXT_TO_EDITOR = {
  paragraph: "paragraph",
  heading: "heading",
  bullet: "bulletListItem",
  numbered: "numberedListItem",
  quote: "quote",
  divider: "divider",
} as const

type TextType = keyof typeof TEXT_TO_EDITOR

const EDITOR_TO_TEXT = new Map<string, TextType>(
  Object.entries(TEXT_TO_EDITOR).map(([text, editor]) => [editor, text as TextType]),
)

const MARKS = ["bold", "italic", "underline", "strike", "code"] as const

/** The shape of a block as BlockNote reports it (editor.document). */
export interface EditorBlock {
  id: string
  type: string
  props: Record<string, unknown>
  content?: unknown
  children: EditorBlock[]
}

/** The shape BlockNote accepts for a new or changed block (a PartialBlock). */
export interface EditorBlockInput {
  id: string
  type: string
  props?: Record<string, string | number | boolean>
  content?: EditorInline[]
}

type EditorStyled = { type: "text"; text: string; styles: Record<string, true> }
type EditorInline = EditorStyled | { type: "link"; href: string; content: EditorStyled[] }

/** What the mapping needs from the registry. */
export interface MappingRegistry {
  isText(type: string): boolean
  has(type: string): boolean
}

function marksOf(styles: unknown): TextStyles {
  const out: TextStyles = {}
  if (styles && typeof styles === "object") {
    for (const mark of MARKS) if ((styles as Record<string, unknown>)[mark] === true) out[mark] = true
  }
  return out
}

function styledFrom(node: unknown): StyledText | null {
  const run = node as { type?: unknown; text?: unknown; styles?: unknown }
  if (run?.type !== "text" || typeof run.text !== "string") return null
  return { type: "text", text: run.text, styles: marksOf(run.styles) }
}

/** BlockNote inline content -> stored inline content. Unknown inline nodes are dropped. */
export function inlineFromEditor(content: unknown): InlineContent[] {
  if (!Array.isArray(content)) return []
  const out: InlineContent[] = []
  for (const node of content) {
    const styled = styledFrom(node)
    if (styled) {
      out.push(styled)
      continue
    }
    const link = node as { type?: unknown; href?: unknown; content?: unknown }
    if (link?.type === "link" && typeof link.href === "string") {
      const runs = Array.isArray(link.content) ? link.content.map(styledFrom).filter((run) => run !== null) : []
      out.push({ type: "link", href: link.href, content: runs })
    }
  }
  return out
}

// BlockNote's code mark excludes every other mark, links included: in the editor, code wins over the
// other marks, and a link wins over code. Stored text may combine them (the read page shows them all).
function styledToEditor(run: StyledText, inLink: boolean): EditorStyled {
  const { code, ...rest } = marksOf(run.styles)
  const styles = code && !inLink ? { code } : rest
  return { type: "text", text: run.text, styles: styles as Record<string, true> }
}

export function inlineToEditor(text: unknown): EditorInline[] {
  if (typeof text === "string") return text === "" ? [] : [{ type: "text", text, styles: {} }]
  if (!Array.isArray(text)) return []
  return (text as InlineContent[]).flatMap((node): EditorInline[] => {
    if (node?.type === "text" && typeof node.text === "string") return [styledToEditor(node, false)]
    if (node?.type === "link" && typeof node.href === "string") {
      const runs = Array.isArray(node.content) ? node.content.filter((run) => run?.type === "text").map((run) => styledToEditor(run, true)) : []
      return [{ type: "link", href: node.href, content: runs }]
    }
    return []
  })
}

const sameMarks = (a: TextStyles, b: TextStyles) => MARKS.every((mark) => a[mark] === b[mark])

/**
 * Inline content in the form the editor reads back: no empty runs, neighbouring runs with the same
 * marks (and link) merged, empty links dropped. Stored text from the agent need not be in this form,
 * so comparisons with what the editor holds go through it.
 */
export function canonicalInline(content: readonly InlineContent[]): InlineContent[] {
  type Run = { text: string; styles: TextStyles; href: string | null }
  const runs: Run[] = []
  for (const node of content) {
    const parts = node.type === "link" ? node.content.map((run) => ({ ...run, href: node.href })) : [{ ...node, href: null }]
    for (const part of parts) {
      if (part.text === "") continue
      const styles = marksOf(part.styles)
      const last = runs.at(-1)
      if (last && last.href === part.href && sameMarks(last.styles, styles)) last.text += part.text
      else runs.push({ text: part.text, styles, href: part.href })
    }
  }
  const out: InlineContent[] = []
  for (const run of runs) {
    const styled: StyledText = { type: "text", text: run.text, styles: run.styles }
    const last = out.at(-1)
    if (run.href === null) out.push(styled)
    else if (last?.type === "link" && last.href === run.href) last.content.push(styled)
    else out.push({ type: "link", href: run.href, content: [styled] })
  }
  return out
}

/** A block's data as the editor would read it back (text blocks canonical, everything else as is). */
export function canonicalContent(block: BlockContent): BlockContent {
  if (!(block.type in TEXT_TO_EDITOR) || block.type === "divider") return block
  const data = block.data as { text?: unknown; level?: unknown } | null
  const text = canonicalInline(inlineFromEditor(inlineToEditor(data?.text)))
  return { ...block, data: block.type === "heading" ? { text, level: headingLevel(data?.level) } : { text } }
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return {}
  try {
    return JSON.parse(value) as unknown
  } catch {
    return {}
  }
}

function headingLevel(level: unknown): 1 | 2 | 3 {
  return level === 1 || level === 3 ? level : 2
}

/** One stored block -> the block BlockNote should hold. */
export function toEditorBlock(block: BlockContent, registry: MappingRegistry): EditorBlockInput {
  const { id, type, data } = block
  if (registry.isText(type) && type in TEXT_TO_EDITOR) {
    const editorType = TEXT_TO_EDITOR[type as TextType]
    if (type === "divider") return { id, type: editorType }
    const text = (data as { text?: unknown } | null)?.text
    const props = type === "heading" ? { level: headingLevel((data as { level?: unknown }).level) } : undefined
    return { id, type: editorType, ...(props ? { props } : {}), content: inlineToEditor(text) }
  }
  if (registry.has(type)) return { id, type, props: { data: JSON.stringify(data ?? {}) } }
  return { id, type: UNSUPPORTED_TYPE, props: { blockType: type, data: JSON.stringify(data ?? null) } }
}

/** One BlockNote block (without its children) -> stored block content. */
export function fromEditorBlock(block: EditorBlock): BlockContent {
  const { id, type, props } = block
  const textType = EDITOR_TO_TEXT.get(type)
  if (textType === "divider") return { id, type: "divider", data: {} }
  if (textType === "heading") {
    return { id, type: "heading", data: { text: inlineFromEditor(block.content), level: headingLevel(props.level) } }
  }
  if (textType) return { id, type: textType, data: { text: inlineFromEditor(block.content) } }
  if (type === UNSUPPORTED_TYPE) return { id, type: String(props.blockType ?? ""), data: parseJson(props.data) }
  return { id, type, data: parseJson(props.data) }
}

export function isEmptyParagraph(block: EditorBlock): boolean {
  return block.type === "paragraph" && inlineFromEditor(block.content).length === 0
}

/**
 * What the editor holds, as stored content in document order. The document is flat: a nested block
 * (an editor bug or a paste) is read as following its parent. An empty paragraph the session does not
 * know yet (BlockNote's trailing block, or a fresh line before the first keystroke) is not reported,
 * so it never becomes an op.
 */
export function readEditorBlocks(blocks: readonly EditorBlock[], known: ReadonlySet<string>): BlockContent[] {
  const out: BlockContent[] = []
  const visit = (block: EditorBlock): void => {
    if (known.has(block.id) || !isEmptyParagraph(block)) out.push(fromEditorBlock(block))
    block.children.forEach(visit)
  }
  blocks.forEach(visit)
  return out
}

/**
 * Read blocks, with every block that is the same as its stored version (once both are canonical)
 * reported in its stored form, so merely loading a block into the editor never turns into an edit.
 */
export function keepStoredForm(read: readonly BlockContent[], stored: readonly BlockContent[]): BlockContent[] {
  const byId = new Map(stored.map((block) => [block.id, block]))
  return read.map((block) => {
    const before = byId.get(block.id)
    if (!before || before.type !== block.type || !jsonEqual(canonicalContent(before).data, block.data)) return block
    return { id: before.id, type: before.type, data: before.data }
  })
}
