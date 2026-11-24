// PDF pagination, property 3, over random documents of every target: the paper size of print.css, nothing painted outside a page, and every word of every block in the PDF.
import { describe, test } from "vitest"

import { paintViolations } from "./pdf-checks"
import { assertPdfKept, checkPdfProperty, pdfTargets } from "./pdf-run"

const targets = await pdfTargets()

describe.each(targets)("$name", (target) => {
  // Feature: pdf-pagination, Property 3: Nothing is painted outside the page
  test("Nothing is painted outside the page", async () => {
    assertPdfKept(await checkPdfProperty(target, "painted-bounds", paintViolations))
  })
})
