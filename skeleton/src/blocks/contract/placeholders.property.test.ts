// Block contract, property 3, over every app's registry in a real browser: no editable element, no placeholder text and no empty field shell in read and print.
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

  // Feature: block-contract, Property 3: Read and print never show placeholders or empty fields
  test.each(blocks)("%s", async (_type, entry) => {
    assertKept(await checkProperty(ctx, entry, "placeholders", options))
  })
})
