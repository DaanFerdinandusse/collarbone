// Built-in text blocks: their types, inline content with marks, and zod data schemas.
// The shapes follow BlockNote's inline content so the editor can map them one to one.

import { z } from "zod"

export interface TextStyles {
  bold?: true
  italic?: true
  underline?: true
  strike?: true
  code?: true
}

export interface StyledText {
  type: "text"
  text: string
  styles: TextStyles
}

export interface LinkContent {
  type: "link"
  href: string
  content: StyledText[]
}

export type InlineContent = StyledText | LinkContent

export const TEXT_BLOCK_TYPES = ["paragraph", "heading", "bullet", "numbered", "quote", "divider"] as const
export type TextBlockType = (typeof TEXT_BLOCK_TYPES)[number]

export function isTextBlockType(type: string): type is TextBlockType {
  return (TEXT_BLOCK_TYPES as readonly string[]).includes(type)
}

const MARKS = ["bold", "italic", "underline", "strike", "code"] as const

// `false` marks are dropped so `{ bold: false }` and `{}` store the same way.
const stylesSchema = z
  .object({
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    strike: z.boolean().optional(),
    code: z.boolean().optional(),
  })
  .transform((styles): TextStyles => {
    const out: TextStyles = {}
    for (const mark of MARKS) if (styles[mark] === true) out[mark] = true
    return out
  })

const styledTextSchema = z
  .object({
    type: z.literal("text"),
    text: z.string(),
    styles: stylesSchema.optional(),
  })
  .transform((node): StyledText => ({ type: "text", text: node.text, styles: node.styles ?? {} }))

// Links render on the shared page and in the PDF, so only safe schemes are stored.
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i

const linkSchema = z.object({
  type: z.literal("link"),
  href: z.string().max(2048).regex(SAFE_HREF, "Links must start with http(s)://, mailto:, tel:, / or #"),
  content: z.array(styledTextSchema),
})

export const inlineContentSchema = z.union([styledTextSchema, linkSchema])

/** Rich text: an array of inline content, or a plain string (stored as one unstyled run). */
export const richTextSchema = z
  .union([z.string(), z.array(inlineContentSchema)])
  .transform((value): InlineContent[] => (typeof value === "string" ? fromPlainText(value) : value))

export const textDataSchema = z.object({ text: richTextSchema })
export const headingDataSchema = z.object({
  text: richTextSchema,
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
})
export const dividerDataSchema = z.object({})

export type TextData = z.output<typeof textDataSchema>
export type HeadingData = z.output<typeof headingDataSchema>
export type DividerData = z.output<typeof dividerDataSchema>

export const textBlockSchemas = {
  paragraph: textDataSchema,
  heading: headingDataSchema,
  bullet: textDataSchema,
  numbered: textDataSchema,
  quote: textDataSchema,
  divider: dividerDataSchema,
} as const satisfies Record<TextBlockType, z.ZodObject>

export function fromPlainText(text: string): InlineContent[] {
  return text === "" ? [] : [{ type: "text", text, styles: {} }]
}

/** The plain text of inline content, link text included. */
export function inlineText(content: readonly InlineContent[]): string {
  return content
    .map((node) => (node.type === "link" ? node.content.map((run) => run.text).join("") : node.text))
    .join("")
}
