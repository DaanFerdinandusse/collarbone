// The kit's own tests: the sample blocks keep every property, and each check fails, with a report an agent can
// act on, on a block that is broken on purpose.
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { defineBlock } from "../define-block"
import { createRegistry, RegistryError } from "../registry"
import { openContext, type CheckContext } from "./checks"
import { checkProperty, type ContractProperty } from "./run"
import brokenOverflow from "./samples/broken/overflow"
import brokenParity from "./samples/broken/parity"
import brokenPlaceholder from "./samples/broken/placeholder"
import brokenStorage from "./samples/broken/storage"
import { blocksTarget, samplesTarget } from "./targets"

const PROPERTIES: ContractProperty[] = ["storage", "overflow", "placeholders", "parity"]
const options = { numRuns: 30, seed: 20261123 }

describe("the sample blocks and the text blocks keep every property", () => {
  const target = samplesTarget()
  let ctx: CheckContext
  beforeAll(async () => {
    ctx = await openContext(target)
  })
  afterAll(() => ctx?.close())

  const cases = target.registry.entries.flatMap((entry) => PROPERTIES.map((property) => [entry.type, property, entry] as const))
  test.each(cases)("%s keeps %s", async (_type, property, entry) => {
    expect(await checkProperty(ctx, entry, property, options)).toBeNull()
  })
})

describe("each check fails on a block broken for it", () => {
  const target = blocksTarget("broken", [brokenStorage, brokenOverflow, brokenPlaceholder, brokenParity])
  let ctx: CheckContext
  beforeAll(async () => {
    ctx = await openContext(target)
  })
  afterAll(() => ctx?.close())
  const run = (type: string, property: ContractProperty) => checkProperty(ctx, target.registry.entry(type)!, property, options)

  test("property 1: data that changes when stored", async () => {
    const report = await run("brokenStorage", "storage")
    expect(report).toMatch(/^brokenStorage, fixture "\w+", title: (90-char word|\d+-word sentence)/)
    expect(report).toContain("parsing the stored form changes it")
    expect(report).toContain("replay: CONTRACT_SEED=")
  })

  test("property 1: the registry already refuses a fixture that does not survive storage", () => {
    const growing = defineBlock({
      ...brokenStorage,
      type: "brokenGrowing",
      fixtures: { typical: { title: "x".repeat(60) }, minimal: { title: "A" }, extreme: { title: "B" } },
    })
    expect(() => createRegistry([growing])).toThrow(RegistryError)
  })

  test("property 2: a title that never wraps, named with its width and element", async () => {
    const report = await run("brokenOverflow", "overflow")
    expect(report).toMatch(/^brokenOverflow, fixture "\w+", title: (90-char word|\d+-word sentence)/)
    expect(report).toMatch(/at 390px: <h3\.broken-title data-field=title> "[\w ]+\.\.\." text spans 0\.\.\d+px of 390px/)
    expect(report!.split("\n").length).toBeLessThanOrEqual(6)
  })

  test("property 3: a labelled seat and the placeholder for an empty optional field", async () => {
    const report = await run("brokenPlaceholder", "placeholders")
    expect(report).toContain("brokenPlaceholder")
    expect(report).toMatch(/note: (removed|empty)/)
    expect(report).toMatch(/shows placeholder text "Add a note"|is shown although field "note" is empty/)
  })

  test("property 3: an optional field shown without a data-field mark", async () => {
    const unmarked = defineBlock({
      ...brokenPlaceholder,
      type: "brokenUnmarked",
      Render: ({ data }) => (
        <div>
          <h3 data-field="title">{data.title}</h3>
          {data.note ? <p>{data.note}</p> : null}
        </div>
      ),
    })
    const local = blocksTarget("unmarked", [unmarked])
    const localCtx = await openContext(local)
    try {
      const report = await checkProperty(localCtx, local.registry.entry("brokenUnmarked")!, "placeholders", options)
      expect(report).toContain(`optional field "note" is shown but no element carries data-field="note"`)
    } finally {
      await localCtx.close()
    }
  })

  test("a Render that throws is reported, not rendered as nothing", async () => {
    const throwing = defineBlock({
      ...brokenOverflow,
      type: "brokenThrows",
      Render: ({ data }) => {
        if (data.title.length > 40) throw new Error("title too long for this layout")
        return <h3 data-field="title">{data.title}</h3>
      },
    })
    const local = blocksTarget("throws", [throwing])
    const localCtx = await openContext(local)
    try {
      const report = await checkProperty(localCtx, local.registry.entry("brokenThrows")!, "overflow", options)
      expect(report).toMatch(/^brokenThrows, fixture "\w+", title: .*:\n  Render throws in (read|print) mode: title too long for this layout/)
    } finally {
      await localCtx.close()
    }
  })

  test("property 4: text hidden on mobile", async () => {
    const report = await run("brokenParity", "parity")
    expect(report).toMatch(/^brokenParity, fixture "typical":/)
    expect(report).toContain(`mobile (390px) differs from desktop (1024px) at word 2: desktop "lisbon three days by", mobile (390px) "lisbon"`)
  })
})
