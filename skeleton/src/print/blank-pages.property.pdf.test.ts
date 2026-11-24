// PDF pagination, property 2, over random documents of every target: no blank page, and the last page holds the last block.
import { describe, test } from "vitest"

import { blankViolations } from "./pdf-checks"
import { assertPdfKept, checkPdfProperty, pdfTargets } from "./pdf-run"

const targets = await pdfTargets()

describe.each(targets)("$name", (target) => {
  // Feature: pdf-pagination, Property 2: No page is blank
  test("No page is blank", async () => {
    assertPdfKept(await checkPdfProperty(target, "blank-pages", blankViolations))
  })
})
