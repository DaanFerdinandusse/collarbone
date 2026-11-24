// The three pdf-pagination properties for one printed document. Each returns short violation lines.

import { blankPageIndices, pageBoxes, pageLinks, pageTexts, paintedOutside } from "../testing/pdf"
import { mmToPt, type PageGeometry } from "./page-geometry"
import { endMarker, startMarker, type BlockLayout, type PrintedCase } from "./pdf-case"

/** Page indices of each block's start and end marker. */
function markerPages(printed: PrintedCase): Map<number, { start: number; end: number }> {
  const links = pageLinks(printed.pdf)
  const first = (marker: string) => links.findIndex((uris) => uris.includes(marker))
  return new Map(printed.layouts.map((layout) => [layout.index, { start: first(startMarker(layout.index)), end: first(endMarker(layout.index)) }]))
}

const name = (layout: BlockLayout) => `block ${layout.index} (${layout.type})`

/**
 * Property 1: a keep-together block that fits on a page starts and ends on the same page, and a keep-with-next
 * block ends on the page where the next block starts, when the two fit on one page together.
 */
export function splitViolations(printed: PrintedCase): string[] {
  const pages = markerPages(printed)
  const out: string[] = []
  const fits = (from: BlockLayout, to: BlockLayout) => to.top + to.height - from.top <= printed.contentHeight
  printed.layouts.forEach((layout, i) => {
    const at = pages.get(layout.index)!
    if (at.start < 0 || at.end < 0) {
      out.push(`${name(layout)} is missing from the PDF (no marker link)`)
      return
    }
    if (layout.keepTogether && layout.height <= printed.contentHeight && at.start !== at.end) {
      out.push(`${name(layout)}, ${Math.round(layout.height)}px tall, is split over pages ${at.start + 1} to ${at.end + 1}`)
    }
    const next = printed.layouts[i + 1]
    if (layout.keepWithNext && next) {
      // A run of keep-with-next blocks moves as one, so measure from the first of the run.
      let head = i
      while (head > 0 && printed.layouts[head - 1].keepWithNext) head -= 1
      const nextAt = pages.get(next.index)!
      if (fits(printed.layouts[head], next) && nextAt.start >= 0 && nextAt.start !== at.end) {
        out.push(`${name(layout)} ends on page ${at.end + 1} but the next block starts on page ${nextAt.start + 1}`)
      }
    }
  })
  return out
}

/**
 * Property 2: no page is one flat colour, and the last page holds the last block. A document that shows nothing
 * still prints one (blank) page; there is nothing else a PDF could hold.
 */
export function blankViolations(printed: PrintedCase): string[] {
  if (printed.layouts.length === 0) return []
  const out = blankPageIndices(printed.pdf).map((index) => `page ${index + 1} is blank`)
  const last = printed.layouts.at(-1)
  const pageCount = pageBoxes(printed.pdf).length
  if (last) {
    const lastPage = markerPages(printed).get(last.index)!.end
    if (lastPage >= 0 && lastPage !== pageCount - 1) {
      out.push(`the last block ends on page ${lastPage + 1} but the PDF has ${pageCount} pages`)
    }
  }
  return out
}

// Whitespace, hyphens and the invisible direction marks a PDF adds around right-to-left runs do not count.
const squash = (text: string): string =>
  text.normalize("NFKC").replace(/[\s\u00ad\u2010\u2011\u200e\u200f\u202a-\u202e\u2066-\u2069-]+/g, "").toUpperCase()

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
const letters = (word: string): string => [...squash(word)].sort().join("")
/**
 * A PDF stores right-to-left text in the order it was painted: the words of a line come out reversed, and the
 * letters around a ligature (lam-alef) swap places. So a right-to-left word counts as present when some word on
 * the pages has the same letters.
 */
function wordFinder(pageTexts: readonly string[]): (word: string) => boolean {
  const joined = pageTexts.map(squash).join("")
  let rtlWords: Set<string> | undefined
  return (word) => {
    const needle = squash(word)
    if (joined.includes(needle)) return true
    if (!RTL.test(needle)) return false
    rtlWords ??= new Set(pageTexts.join(" ").split(/\s+/).filter((token) => RTL.test(token)).map(letters))
    return rtlWords.has(letters(word))
  }
}

/**
 * Property 3: every page has the paper size of print.css, nothing is painted outside a page, and every visible
 * text node of every block is in the PDF on the pages the block spans (so nothing was clipped away).
 */
export function paintViolations(printed: PrintedCase, geometry: PageGeometry): string[] {
  const out: string[] = []
  const width = mmToPt(geometry.widthMm)
  const height = mmToPt(geometry.heightMm)
  pageBoxes(printed.pdf).forEach((box, index) => {
    if (Math.abs(box.width - width) > 1 || Math.abs(box.height - height) > 1) {
      out.push(`page ${index + 1} is ${box.width.toFixed(1)} x ${box.height.toFixed(1)} pt, not ${width.toFixed(1)} x ${height.toFixed(1)}`)
    }
  })
  for (const item of paintedOutside(printed.pdf)) {
    out.push(`page ${item.page + 1}: ${item.kind} "${item.text}" painted at [${item.bbox.map(Math.round).join(", ")}], outside the page`)
  }
  const raw = pageTexts(printed.pdf)
  const texts = raw.map(squash)
  const pages = markerPages(printed)
  for (const layout of printed.layouts) {
    const at = pages.get(layout.index)!
    if (at.start < 0 || at.end < 0) continue
    const spanned = texts.slice(at.start, at.end + 1).join("")
    // Whole text nodes first. A block laid out in columns that breaks across pages interleaves its columns in
    // the PDF text, so a node then only needs each of its words on the block's pages.
    const hasWord = wordFinder(raw.slice(at.start, at.end + 1))
    const shown = (text: string) => spanned.includes(squash(text)) || text.split(/\s+/).every(hasWord)
    const missing = layout.texts.find((text) => !shown(text))
    if (missing) out.push(`${name(layout)}: "${missing.slice(0, 50)}" is not in the PDF on pages ${at.start + 1} to ${at.end + 1}`)
  }
  return out
}
