// The short outline the agent reads: one line per block with id, type, revision and a preview.
//
//   doc "Lisbon in May" seq=12 blocks=3
//   k3Jd9aPq01Xz [heading v2] Day 1: Alfama
//   Q8vLm2Rt5Wn0 [stay v1 by person] Hotel Alfama · 3
//   Zp0x7Hc4Ld2s [paragraph v1] Walk up to the Miradouro de Santa Luzia and…

import { inlineText, isTextBlockType, type InlineContent } from "./text"
import type { Block, Doc } from "./types"

const PREVIEW_MAX = 80

const TITLE_MAX = 80

/**
 * The name to show for a document: its own title, or else the first heading or `title` field of a custom
 * block (a cover, a header), cut at a word to at most 80 characters. Empty when it has neither.
 */
export function documentTitle(doc: Pick<Doc, "title" | "blocks">): string {
  const own = squash(doc.title)
  if (own) return own
  for (const block of doc.blocks) {
    const data = block.data as Record<string, unknown> | null
    const text = block.type === "heading" ? blockText(block) : !isTextBlockType(block.type) && typeof data?.title === "string" ? squash(data.title) : ""
    if (text) return text.length <= TITLE_MAX ? text : `${text.slice(0, TITLE_MAX).replace(/\s+\S*$/, "")}…`
  }
  return ""
}

export function outline(blocks: readonly Block[]): string {
  return blocks.map(outlineLine).join("\n")
}

export function documentOutline(doc: Doc): string {
  const header = `doc ${JSON.stringify(doc.title)} seq=${doc.seq} blocks=${doc.blocks.length}`
  return doc.blocks.length === 0 ? `${header}\n(empty document)` : `${header}\n${outline(doc.blocks)}`
}

export function outlineLine(block: Block): string {
  const author = block.by === "human" ? " by person" : ""
  return `${block.id} [${block.type} v${block.v}${author}] ${truncate(blockText(block))}`.trimEnd()
}

/**
 * The visible text of a block on one line: inline text for text blocks, the string and number
 * leaves of the data (in key order) for custom blocks.
 */
export function blockText(block: Pick<Block, "type" | "data">): string {
  if (isTextBlockType(block.type)) {
    const text = (block.data as { text?: unknown } | null)?.text
    return Array.isArray(text) ? squash(inlineText(text as InlineContent[])) : ""
  }
  const parts: string[] = []
  collectLeaves(block.data, parts)
  return parts.join(" · ")
}

function collectLeaves(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    const text = squash(value)
    if (text) out.push(text)
  } else if (typeof value === "number" && Number.isFinite(value)) {
    out.push(String(value))
  } else if (Array.isArray(value)) {
    for (const item of value) collectLeaves(item, out)
  } else if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectLeaves(item, out)
  }
}

function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function truncate(text: string): string {
  return text.length <= PREVIEW_MAX ? text : `${text.slice(0, PREVIEW_MAX - 1)}…`
}
