// PDF pagination, property 1, over random documents of every target: every keep-together block that fits on a page is on one page, and a keep-with-next block stays with the next.
import { describe, test } from "vitest"

import { splitViolations } from "./pdf-checks"
import { assertPdfKept, checkPdfProperty, pdfTargets } from "./pdf-run"

const targets = await pdfTargets()

describe.each(targets)("$name", (target) => {
  // Feature: pdf-pagination, Property 1: A keep-together block is never split across pages
  test("A keep-together block is never split across pages", async () => {
    assertPdfKept(await checkPdfProperty(target, "pagination", splitViolations))
  })
})
