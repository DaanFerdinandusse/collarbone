// The built-in text blocks as the registry sees them. The editor renders them with BlockNote's own
// blocks; the read and print renders are the print engineer's. Data schemas live in doc/text.ts.

import { textBlockSchemas, type TextBlockType } from "../doc/text"
import type { BlockPdfOptions, BlockSchema } from "./define-block"

export interface TextBlockInfo {
  type: TextBlockType
  title: string
  agent: { whenToUse: string; avoidWhen?: string }
  schema: BlockSchema
  pdf: BlockPdfOptions
  skeleton: { minHeight: number }
}

export const TEXT_BLOCKS: readonly TextBlockInfo[] = [
  {
    type: "paragraph",
    title: "Paragraph",
    agent: { whenToUse: "Running prose. `text` is a string or inline content with marks and links." },
    schema: textBlockSchemas.paragraph,
    pdf: {},
    skeleton: { minHeight: 24 },
  },
  {
    type: "heading",
    title: "Heading",
    agent: {
      whenToUse: "A section title. `level` 1 to 3 (default 2).",
      avoidWhen: "A section that has its own marker block in this app.",
    },
    schema: textBlockSchemas.heading,
    pdf: { keepWithNext: true },
    skeleton: { minHeight: 32 },
  },
  {
    type: "bullet",
    title: "Bulleted item",
    agent: { whenToUse: "One item of an unordered list; consecutive items form the list." },
    schema: textBlockSchemas.bullet,
    pdf: {},
    skeleton: { minHeight: 24 },
  },
  {
    type: "numbered",
    title: "Numbered item",
    agent: { whenToUse: "One step of an ordered list; consecutive items are numbered together." },
    schema: textBlockSchemas.numbered,
    pdf: {},
    skeleton: { minHeight: 24 },
  },
  {
    type: "quote",
    title: "Quote",
    agent: { whenToUse: "A quotation or a short note set apart from the prose." },
    schema: textBlockSchemas.quote,
    pdf: { keepTogether: true },
    skeleton: { minHeight: 32 },
  },
  {
    type: "divider",
    title: "Divider",
    agent: { whenToUse: "A horizontal rule between two parts. It has no fields." },
    schema: textBlockSchemas.divider,
    pdf: {},
    skeleton: { minHeight: 16 },
  },
]
