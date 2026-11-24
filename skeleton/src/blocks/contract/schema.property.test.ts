// Block contract, property 1, over every app's registry: fixtures and generated data parse and survive storage.
import { describe, test } from "vitest"

import { assertKept, checkProperty, runOptions } from "./run"
import { appTargets } from "./targets"

const targets = await appTargets()

describe.each(targets)("$name", (target) => {
  const options = runOptions(target.registry.entries.length)
  const blocks = target.registry.entries.map((entry) => [entry.type, entry] as const)

  // Feature: block-contract, Property 1: Every fixture satisfies its schema and survives storage
  test.each(blocks)("%s", async (_type, entry) => {
    assertKept(await checkProperty({ target }, entry, "storage", options))
  })
})
