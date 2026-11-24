// Runs one block-contract property for one block: every fixture first, then generated variants with
// fast-check (shrunk on failure). Returns a short report naming the block, the data and the offending element.

import fc from "fast-check"

import type { BlockEntry } from "../registry"
import {
  overflowViolations,
  parityViolations,
  placeholderViolations,
  storageViolations,
  unmarkedFieldViolations,
  type CheckContext,
} from "./checks"
import { entryFixtures } from "./fixtures"
import { declaredPlaceholders, RenderFailure, type Placeholders } from "./render"
import { describeVariant, fixtureVariants, longTextArb, sparseArb, type Variant } from "./variants"

export type ContractProperty = "storage" | "overflow" | "placeholders" | "parity"

export interface RunOptions {
  numRuns: number
  seed?: number
}

/**
 * Generated variants per block (the fixtures come on top): at least 30, and at least 100 over the registry.
 * CONTRACT_RUNS overrides the count, CONTRACT_SEED replays a reported failure.
 */
export function runOptions(blockCount: number): RunOptions {
  const runs = Number(process.env.CONTRACT_RUNS)
  const seed = Number(process.env.CONTRACT_SEED)
  return {
    numRuns: Number.isInteger(runs) && runs > 0 ? runs : Math.max(30, Math.ceil(100 / Math.max(1, blockCount))),
    ...(process.env.CONTRACT_SEED && Number.isInteger(seed) ? { seed } : {}),
  }
}

class Violation extends Error {
  constructor(readonly lines: string[]) {
    super(lines.join("\n"))
  }
}

type Check = (variant: Variant) => Promise<string[]>

/** Property 1 needs no browser, so its context may be just the target. */
export type KitContext = CheckContext | Pick<CheckContext, "target">

function withBrowser(ctx: KitContext): CheckContext {
  if (!("screen" in ctx)) throw new Error("This property renders in a browser: pass the context from openContext().")
  return ctx
}

/** A Render that throws is a violation of whichever property met it. */
const reportingThrows =
  (check: Check): Check =>
  async (variant) => {
    try {
      return await check(variant)
    } catch (error) {
      if (error instanceof RenderFailure) return [error.message]
      throw error
    }
  }

function checkFor(kit: KitContext, entry: BlockEntry, property: ContractProperty, placeholders: Placeholders): Check {
  if (property === "storage") return async (variant) => storageViolations(kit, variant)
  const ctx = withBrowser(kit)
  switch (property) {
    case "overflow":
      return (variant) => overflowViolations(ctx, variant)
    case "placeholders":
      return (variant) => placeholderViolations(ctx, entry, variant, placeholders)
    case "parity":
      return (variant) => parityViolations(ctx, variant)
  }
}

function report(entry: BlockEntry, variant: Variant, lines: string[], replay?: string): string {
  const shown = lines.slice(0, 3).map((line) => `  ${line}`)
  if (lines.length > 3) shown.push(`  ... and ${lines.length - 3} more`)
  return [`${entry.type}, ${describeVariant(variant)}:`, ...shown, ...(replay ? [`  ${replay}`] : [])].join("\n")
}

/** Null when the block keeps the property; otherwise the failure report. */
export async function checkProperty(
  ctx: KitContext,
  entry: BlockEntry,
  property: ContractProperty,
  options: RunOptions,
): Promise<string | null> {
  const { registry } = ctx.target
  const fixtures = entryFixtures(entry)
  const seeds = fixtureVariants(registry, entry.type, fixtures)
  if (seeds.length !== Object.keys(fixtures).length) {
    const bad = Object.keys(fixtures).find((name) => !seeds.some((seed) => seed.fixture === name))
    return `${entry.type}, fixture "${bad}": does not satisfy the schema`
  }
  const placeholders = declaredPlaceholders(entry, property === "placeholders" ? seeds.map((seed) => seed.data) : [])
  const check = reportingThrows(checkFor(ctx, entry, property, placeholders))
  const unmarked = reportingThrows((variant) => unmarkedFieldViolations(withBrowser(ctx), entry, variant))

  for (const variant of seeds) {
    const lines = await check(variant)
    if (property === "placeholders") lines.push(...(await unmarked(variant)))
    if (lines.length) return report(entry, variant, lines)
  }

  const long = longTextArb(registry, entry.type, fixtures)
  const sparse = sparseArb(registry, entry.type, fixtures)
  const arbitraries = { storage: [long, sparse], overflow: [long], placeholders: [sparse], parity: [long, sparse] }[property]
  const result = await fc.check(
    fc.asyncProperty(fc.oneof(...arbitraries), async (variant) => {
      const lines = await check(variant)
      if (lines.length) throw new Violation(lines)
    }),
    { numRuns: options.numRuns, ...(options.seed === undefined ? {} : { seed: options.seed }) },
  )
  if (!result.failed) return null
  const [variant] = result.counterexample ?? []
  const error = result.errorInstance
  if (!variant || !(error instanceof Violation)) return `${entry.type}: ${String(error ?? "property failed")}`
  return report(entry, variant, error.lines, `replay: CONTRACT_SEED=${result.seed}`)
}

/** Fails the test with the report alone: no stack, so an agent reads only what to fix. */
export function assertKept(report: string | null): void {
  if (!report) return
  const error = new Error(report)
  error.name = "BlockContractFailure"
  error.stack = `BlockContractFailure: ${report}`
  throw error
}
