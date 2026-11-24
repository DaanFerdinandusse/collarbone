// Random documents for the PDF tests and a printer that also reports where each block landed.
//
// How a block's pages are found: before printing, every block wrapper gets two invisible marker links, a 1px
// box at its top-left corner and another at its bottom-left corner, each with its own URL. Chromium writes a
// link annotation for each into the page it lands on, and mupdf reads them back: no text, no paint, no space
// taken (they are absolutely positioned inside the wrapper, which document.css makes position: relative).
// Pagination is monotonic in document order, so everything between the two markers lies on the pages from the
// start marker's to the end marker's: start page = end page means the block was not split. The kit's own tests
// (checks.pdf.test.ts) show that a forced split, an orphaned heading and a blank page are found.
//
// Earlier attempts and why they failed: markers as text in the flow can land in a trailing margin past the end
// of the last page, and Chromium adds a page for them; text clipped to a 1px box is not written to the PDF.

import fc from "fast-check"
import type { Page } from "puppeteer-core"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { entryFixtures } from "../blocks/contract/fixtures"
import { pageHtml, serveOffline, openVisiblePage } from "../blocks/contract/browser"
import type { Target } from "../blocks/contract/targets"
import type { BlockEntry } from "../blocks/registry"
import type { Block } from "../doc"
import { DocumentView } from "./document-view"
import { contentBox, type PageGeometry } from "./page-geometry"
import { printToPdf, settlePage } from "./pdf"

export interface CaseBlock {
  type: string
  /** The fixture a custom block came from; text blocks are generated. */
  fixture?: string
  data: unknown
}

export interface PdfCase {
  blocks: CaseBlock[]
}

/** Where one rendered block sits in the print layout (CSS px) and what it says. */
export interface BlockLayout {
  index: number
  id: string
  type: string
  keepTogether: boolean
  keepWithNext: boolean
  top: number
  height: number
  /** The visible text nodes of the block, whitespace collapsed, in document order. */
  texts: string[]
}

export interface PrintedCase {
  pdf: Uint8Array
  layouts: BlockLayout[]
  /** Printable height of one page in CSS px. */
  contentHeight: number
}

const WORDS = ["morning", "walk", "along", "the", "river", "to", "a", "small", "bakery", "where", "locals", "queue", "for", "custard", "tarts", "before", "work", "then", "tram", "uphill", "past", "tiled", "houses", "and", "quiet", "squares"]

export const startMarker = (index: number): string => `https://collarbone.test/marker/${index}/start`
export const endMarker = (index: number): string => `https://collarbone.test/marker/${index}/end`

const sentence = (min: number, max: number) =>
  fc.array(fc.constantFrom(...WORDS), { minLength: min, maxLength: max }).map((words) => words.join(" "))

function textBlockArb(): fc.Arbitrary<CaseBlock> {
  return fc.oneof(
    { weight: 5, arbitrary: sentence(3, 160).map((text) => ({ type: "paragraph", data: { text } })) },
    { weight: 2, arbitrary: fc.tuple(sentence(1, 10), fc.constantFrom(1, 2, 3)).map(([text, level]) => ({ type: "heading", data: { text, level } })) },
    { weight: 2, arbitrary: fc.tuple(fc.constantFrom("bullet", "numbered"), sentence(1, 30)).map(([type, text]) => ({ type, data: { text } })) },
    { weight: 1, arbitrary: sentence(5, 60).map((text) => ({ type: "quote", data: { text } })) },
    { weight: 1, arbitrary: fc.constant({ type: "divider", data: {} }) },
    { weight: 1, arbitrary: fc.constant({ type: "paragraph", data: { text: "" } }) },
  )
}

function customBlockArb(entries: readonly BlockEntry[]): fc.Arbitrary<CaseBlock> | null {
  const choices = entries.flatMap((entry) =>
    Object.entries(entryFixtures(entry)).map(([fixture, data]) => ({ type: entry.type, fixture, data, weight: entry.pdf.keepTogether ? 3 : 1 })),
  )
  if (choices.length === 0) return null
  return fc.oneof(...choices.map(({ weight, ...block }) => ({ weight, arbitrary: fc.constant(block) })))
}

/**
 * A document of 1 to 40 blocks: text of random length mixed with the target's custom blocks (every fixture,
 * keep-together blocks three times as often), sometimes ending in empty paragraphs.
 */
export function pdfCaseArb(target: Target): fc.Arbitrary<PdfCase> {
  const custom = customBlockArb(target.registry.entries.filter((entry) => entry.kind === "custom"))
  const block = custom ? fc.oneof({ weight: 3, arbitrary: textBlockArb() }, { weight: 2, arbitrary: custom }) : textBlockArb()
  return fc
    .tuple(fc.array(block, { minLength: 1, maxLength: 40 }), fc.nat({ max: 3 }))
    .map(([blocks, trailing]) => ({
      blocks: [...blocks, ...Array.from({ length: trailing }, () => ({ type: "paragraph", data: { text: "" } }))],
    }))
}

export function caseBlocks(pdfCase: PdfCase): Block[] {
  return pdfCase.blocks.map((block, index) => ({ id: `b${index}`, type: block.type, data: block.data, v: 1, by: "agent" }))
}

/** Short description for failure messages: "0 heading, 1 sampleCard/extreme, 2 paragraph (64 words)". */
export function describeCase(pdfCase: PdfCase): string {
  return pdfCase.blocks
    .map((block, index) => {
      const text = (block.data as { text?: unknown }).text
      const detail = block.fixture ? `/${block.fixture}` : typeof text === "string" ? ` (${text ? text.split(" ").length : 0} words)` : ""
      return `${index} ${block.type}${detail}`
    })
    .join(", ")
}

const MARKER_CSS =
  ".cb-test-marker{position:absolute;left:0;display:block;width:1px;height:1px}" +
  ".cb-test-start{top:0}.cb-test-end{bottom:0}"

const MARKER_SCRIPT = `
for (const wrapper of document.querySelectorAll("[data-block-id]")) {
  const index = wrapper.getAttribute("data-block-id").slice(1)
  const marker = (kind) => {
    const link = document.createElement("a")
    link.className = "cb-test-marker cb-test-" + kind
    link.href = "https://collarbone.test/marker/" + index + "/" + kind
    return link
  }
  wrapper.prepend(marker("start"))
  wrapper.append(marker("end"))
}`

const LAYOUT_SCRIPT = `
[...document.querySelectorAll("[data-block-id]")].map((el) => {
  const r = el.getBoundingClientRect()
  const texts = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (parent.closest("style, script, .cb-test-marker") || parent.getClientRects().length === 0) continue
    if (getComputedStyle(parent).visibility === "hidden") continue
    const text = node.data.replace(/\\s+/g, " ").trim()
    if (text) texts.push(text)
  }
  return { id: el.getAttribute("data-block-id"), top: r.top + scrollY, height: r.height, texts }
})`

export interface CasePrinter {
  print(pdfCase: PdfCase): Promise<PrintedCase>
  close(): Promise<void>
}

/** One page reused for every document of a target: load, measure, print. */
export async function openCasePrinter(target: Target, geometry: PageGeometry): Promise<CasePrinter> {
  const page: Page = await openVisiblePage()
  await serveOffline(page)
  const box = contentBox(geometry)
  // Screen layout at the printable width with print media: the same line breaks as the PDF, measurable.
  await page.setViewport({ width: Math.floor(box.width), height: Math.floor(box.height) })
  await page.emulateMediaType("print")
  const css = `${target.css}\n${MARKER_CSS}`
  return {
    async print(pdfCase) {
      const blocks = caseBlocks(pdfCase)
      const view = renderToStaticMarkup(createElement(DocumentView, { doc: { blocks }, registry: target.registry, mode: "print" }))
      await page.setContent(pageHtml(css, `<main class="cb-print-page">${view}</main><script>${MARKER_SCRIPT}</script>`), { waitUntil: "load" })
      await settlePage(page, 5_000)
      const measured = (await page.evaluate(LAYOUT_SCRIPT)) as { id: string; top: number; height: number; texts: string[] }[]
      const layouts = measured.map((item): BlockLayout => {
        const index = Number(item.id.slice(1))
        const entry = target.registry.entry(blocks[index].type)
        return {
          index,
          id: item.id,
          type: blocks[index].type,
          keepTogether: entry?.pdf.keepTogether ?? false,
          keepWithNext: entry?.pdf.keepWithNext ?? false,
          top: item.top,
          height: item.height,
          texts: item.texts,
        }
      })
      return { pdf: await printToPdf(page), layouts, contentHeight: box.height }
    },
    close: () => page.browserContext().close(),
  }
}
