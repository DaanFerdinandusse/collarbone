// Reads page boxes, text, blank pages and content painted outside the page.
// This helper uses mupdf, an AGPL dev dependency, only in tests.

import * as mupdf from "mupdf"

export interface PageBox {
  /** Points (1/72 inch). */
  width: number
  height: number
}

export interface PaintedOutside {
  page: number
  kind: "text" | "image"
  bbox: [number, number, number, number]
  text: string
}

const opened = new WeakMap<Uint8Array, mupdf.Document>()

function open(pdf: Uint8Array): mupdf.Document {
  let doc = opened.get(pdf)
  if (!doc) {
    doc = mupdf.Document.openDocument(pdf, "application/pdf")
    opened.set(pdf, doc)
  }
  return doc
}

function eachPage<T>(pdf: Uint8Array, read: (page: mupdf.Page, index: number) => T): T[] {
  const doc = open(pdf)
  return Array.from({ length: doc.countPages() }, (_, index) => read(doc.loadPage(index), index))
}

export function pageBoxes(pdf: Uint8Array): PageBox[] {
  return eachPage(pdf, (page) => {
    const [x0, y0, x1, y1] = page.getBounds()
    return { width: x1 - x0, height: y1 - y0 }
  })
}

/** The text of each page as mupdf extracts it (whitespace kept). */
export function pageTexts(pdf: Uint8Array): string[] {
  return eachPage(pdf, (page) => page.toStructuredText("preserve-whitespace").asText())
}

/**
 * Indices of pages where every pixel has one colour (rendered at 0.4x). The last row and column are left out:
 * the page edge falls inside them, so they are blended with the transparent outside.
 */
export function blankPageIndices(pdf: Uint8Array): number[] {
  return eachPage(pdf, (page, index) => {
    const pixmap = page.toPixmap([0.4, 0, 0, 0.4, 0, 0], mupdf.ColorSpace.DeviceRGB, false)
    const pixels = pixmap.getPixels()
    const n = pixmap.getNumberOfComponents()
    const width = pixmap.getWidth()
    const height = pixmap.getHeight()
    for (let y = 0; y < height - 1; y += 1) {
      for (let x = 0; x < width - 1; x += 1) {
        const at = (y * width + x) * n
        for (let c = 0; c < n; c += 1) if (pixels[at + c] !== pixels[c]) return -1
      }
    }
    return index
  }).filter((index) => index >= 0)
}

/** Text blocks and images whose box reaches outside the page (half a point of tolerance). */
export function paintedOutside(pdf: Uint8Array): PaintedOutside[] {
  const found: PaintedOutside[] = []
  eachPage(pdf, (page, index) => {
    const [px0, py0, px1, py1] = page.getBounds()
    const outside = (b: number[]) => b[0] < px0 - 0.5 || b[1] < py0 - 0.5 || b[2] > px1 + 0.5 || b[3] > py1 + 0.5
    let block: { bbox: number[]; text: string } | null = null
    page.toStructuredText("preserve-whitespace").walk({
      beginTextBlock(bbox) {
        block = { bbox: [...bbox], text: "" }
      },
      onChar(c) {
        if (block && block.text.length < 40) block.text += c
      },
      endTextBlock() {
        if (block && outside(block.bbox)) {
          found.push({ page: index, kind: "text", bbox: block.bbox as PaintedOutside["bbox"], text: block.text.trim() })
        }
        block = null
      },
      onImageBlock(bbox) {
        if (outside([...bbox])) found.push({ page: index, kind: "image", bbox: [...bbox] as PaintedOutside["bbox"], text: "" })
      },
    })
  })
  return found
}

/** The link targets (URIs) of each page, from the PDF's link annotations. */
export function pageLinks(pdf: Uint8Array): string[][] {
  return eachPage(pdf, (page) => page.getLinks().map((link) => link.getURI()))
}

/** Indices of the pages whose text contains the marker. */
export function pagesContaining(pdf: Uint8Array, marker: string): number[] {
  return pageTexts(pdf).flatMap((text, index) => (text.includes(marker) ? [index] : []))
}
