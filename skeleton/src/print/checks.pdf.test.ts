// The PDF checks catch what they promise: each runs on a document printed with a deliberately broken stylesheet.
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { samplesTarget } from "../blocks/contract/targets"
import { blankViolations, paintViolations, splitViolations } from "./pdf-checks"
import { openCasePrinter, type CasePrinter, type PdfCase } from "./pdf-case"
import { printGeometry } from "./pdf-run"

const prose = "morning walk along the river to a small bakery where locals queue for custard tarts ".repeat(14)
const card = { type: "sampleCard", fixture: "extreme", data: samplesTarget().registry.definition("sampleCard")!.fixtures.extreme }

/** Enough prose to fill most of a page, then cards and headings that land near the page foot. */
const nearFoot: PdfCase = {
  blocks: [
    ...Array.from({ length: 4 }, () => ({ type: "paragraph", data: { text: prose } })),
    card,
    { type: "heading", data: { text: "Day two", level: 2 } },
    { type: "paragraph", data: { text: prose } },
    card,
    { type: "paragraph", data: { text: prose } },
  ],
}

/**
 * Grows a paragraph a few words at a time, so the blocks after it slide down past the foot of page 1, until the
 * check reports something. A check that never fires fails the test that uses this.
 */
async function firstViolations(
  printer: CasePrinter,
  blocks: (filler: string) => PdfCase["blocks"],
  check: (printed: Awaited<ReturnType<CasePrinter["print"]>>) => string[],
): Promise<string[]> {
  for (let words = 0; words < 400; words += 4) {
    const found = check(await printer.print({ blocks: blocks(`${prose}${prose}${"tram ".repeat(words)}`) }))
    if (found.length) return found
  }
  return []
}

function printerWith(extraCss: string): Promise<CasePrinter> {
  const target = samplesTarget()
  return openCasePrinter({ ...target, css: `${target.css}\n${extraCss}` }, printGeometry())
}

describe("the PDF checks", () => {
  let good: CasePrinter
  beforeAll(async () => {
    good = await printerWith("")
  })
  afterAll(() => good?.close())

  test("pass on a document printed with print.css", async () => {
    const printed = await good.print(nearFoot)
    expect(printed.layouts.some((layout) => layout.keepTogether)).toBe(true)
    expect(splitViolations(printed)).toEqual([])
    expect(blankViolations(printed)).toEqual([])
    expect(paintViolations(printed, printGeometry())).toEqual([])
  })

  test("find a card split over two pages when keep-together is switched off", async () => {
    const broken = await printerWith(".cb-keep-together { break-inside: auto !important }")
    try {
      const found = await firstViolations(broken, (filler) => [{ type: "paragraph", data: { text: filler } }, card], splitViolations)
      expect(found.join("\n")).toMatch(/^block 1 \(sampleCard\), \d+px tall, is split over pages 1 to 2$/m)
    } finally {
      await broken.close()
    }
  })

  test("find a heading left at the foot of a page when keep-with-next is switched off", async () => {
    const broken = await printerWith(".cb-keep-with-next, .cb-doc h2 { break-after: auto !important } .cb-keep-together { break-inside: auto !important }")
    try {
      const found = await firstViolations(
        broken,
        (filler) => [
          { type: "paragraph", data: { text: filler } },
          { type: "heading", data: { text: "Day two", level: 2 } },
          { type: "paragraph", data: { text: prose } },
        ],
        splitViolations,
      )
      expect(found.join("\n")).toMatch(/block 1 \(heading\) ends on page 1 but the next block starts on page 2/)
    } finally {
      await broken.close()
    }
  })

  test("find a blank page", async () => {
    const broken = await printerWith(".cb-doc::after { content: ''; display: block; height: 1px; break-before: page }")
    try {
      expect(blankViolations(await broken.print(nearFoot)).join("\n")).toMatch(/page \d is blank/)
    } finally {
      await broken.close()
    }
  })

  test("find text pushed off the page", async () => {
    const broken = await printerWith(".cb-p { margin-left: -40mm; white-space: nowrap }")
    try {
      const pushed: PdfCase = { blocks: [{ type: "paragraph", data: { text: "Quokka zebra narwhal okapi axolotl pangolin." } }] }
      const lines = paintViolations(await broken.print(pushed), printGeometry())
      expect(lines.join("\n")).toMatch(/painted at .* outside the page|block 0 \(paragraph\): "Quokka zebra .*" is not in the PDF on pages 1 to 1/)
    } finally {
      await broken.close()
    }
  })
})
