// Block contract, property 2, over every app's registry in a real browser: no horizontal overflow at 390 px, 1024 px and the print width, also with very long words.
import { afterAll, beforeAll, describe, test } from "vitest"

import { openContext, type CheckContext } from "./checks"
import { assertKept, checkProperty, runOptions } from "./run"
import { appTargets } from "./targets"

const targets = await appTargets()

describe.each(targets)("$name", (target) => {
  let ctx: CheckContext
  beforeAll(async () => {
    ctx = await openContext(target)
  })
  afterAll(() => ctx?.close())
  const options = runOptions(target.registry.entries.length)
  const blocks = target.registry.entries.map((entry) => [entry.type, entry] as const)

  // Feature: block-contract, Property 2: No block overflows its container at any width
  test.each(blocks)("%s", async (_type, entry) => {
    assertKept(await checkProperty(ctx, entry, "overflow", options))
  })
})
