// Generated block data for the contract properties. Each variant starts from a fixture (the seed) and changes
// it one step at a time; the block's schema decides which steps stand, so every variant is data the block can
// really receive. The `changes` list names what was changed, for short failure messages.

import fc from "fast-check"

import type { Registry } from "../registry"
import { allPaths, getAt, parseData, pathKey, setAt, type Path } from "./data"

export interface Variant {
  type: string
  fixture: string
  data: unknown
  changes: string[]
}

const WIDE = "WMQGOHDNmw"
const WORDS = ["harbour", "the", "ferry", "leaves", "at", "seven", "and", "returns", "after", "dark", "from", "a", "small", "pier", "beside", "market", "square", "with", "café"]

/** A 90-character word without a break opportunity, from the widest letters. */
export const longWordArb = fc
  .array(fc.constantFrom(...WIDE), { minLength: 90, maxLength: 90 })
  .map((letters) => letters.join(""))

/** A very long sentence of ordinary words. */
export const longSentenceArb = fc
  .array(fc.constantFrom(...WORDS), { minLength: 60, maxLength: 120 })
  .map((words) => words.join(" "))

const LIST_CAP = 30

function stringPaths(data: unknown): Path[] {
  return allPaths(data).filter((path) => typeof getAt(data, path) === "string")
}

function arrayPaths(data: unknown): Path[] {
  return allPaths(data).filter((path) => Array.isArray(getAt(data, path)))
}

/** Object keys (at any depth) that may be removed, in the parent-first order of allPaths. */
function keyPaths(data: unknown): Path[] {
  return allPaths(data).filter((path) => typeof path[path.length - 1] === "string")
}

class VariantBuilder {
  changes: string[] = []
  constructor(
    private readonly registry: Registry,
    readonly type: string,
    readonly fixture: string,
    public data: unknown,
  ) {}

  /** Applies the change when the schema accepts the result; returns whether it did. */
  try(path: Path, value: unknown, label: string): boolean {
    const parent = getAt(this.data, path.slice(0, -1))
    if (parent === null || typeof parent !== "object") return false
    if (value === undefined && getAt(this.data, path) === undefined) return false
    const next = parseData(this.registry, this.type, setAt(this.data, path, value))
    if (next === null) return false
    this.data = next
    this.changes.push(`${pathKey(path)}: ${label}`)
    return true
  }

  /** The longest prefix of `text` (halving down to 8 characters) that the schema accepts at `path`. */
  tryText(path: Path, text: string, label: string): void {
    for (let length = text.length; length >= 8; length = Math.floor(length / 2)) {
      if (this.try(path, text.slice(0, length), length === text.length ? label : `${label}, cut to ${length}`)) return
    }
  }

  build(): Variant {
    return { type: this.type, fixture: this.fixture, data: this.data, changes: this.changes }
  }
}

function seeds(registry: Registry, type: string, fixtures: Record<string, unknown>): [string, unknown][] {
  return Object.entries(fixtures).flatMap(([name, value]): [string, unknown][] => {
    const parsed = parseData(registry, type, value)
    return parsed === null ? [] : [[name, parsed]]
  })
}

/**
 * Property 2 data: string fields replaced by a 90-character unbroken word or a very long sentence, and lists
 * grown to their maximum (at most 30 items).
 */
export function longTextArb(registry: Registry, type: string, fixtures: Record<string, unknown>): fc.Arbitrary<Variant> {
  return fc.constantFrom(...seeds(registry, type, fixtures)).chain(([fixture, data]) => {
    const strings = stringPaths(data)
    return fc
      .record({
        kinds: fc.array(fc.constantFrom("keep", "word", "sentence"), { minLength: strings.length, maxLength: strings.length }),
        word: longWordArb,
        sentence: longSentenceArb,
        grow: fc.boolean(),
      })
      .map(({ kinds, word, sentence, grow }) => {
        const builder = new VariantBuilder(registry, type, fixture, data)
        if (grow) growLists(builder)
        // Paths of the original data: growing lists only appends, so they still point at the same fields.
        strings.forEach((path, index) => {
          if (kinds[index] === "word") builder.tryText(path, word, "90-char word")
          if (kinds[index] === "sentence") builder.tryText(path, sentence, `${sentence.split(" ").length}-word sentence`)
        })
        return builder.build()
      })
  })
}

function growLists(builder: VariantBuilder): void {
  for (const path of arrayPaths(builder.data)) {
    const list = getAt(builder.data, path) as unknown[]
    if (list.length === 0) continue
    let grown = list.length
    while (grown < LIST_CAP && builder.try([...path, grown], list[list.length - 1], "")) grown += 1
    // One change line per list instead of one per item.
    builder.changes = builder.changes.filter((line) => !line.startsWith(`${pathKey(path)}.`))
    if (grown > list.length) builder.changes.push(`${pathKey(path)}: grown to ${grown} items`)
  }
}

/** Property 3 data: optional fields removed, strings emptied and lists cleared, wherever the schema allows. */
export function sparseArb(registry: Registry, type: string, fixtures: Record<string, unknown>): fc.Arbitrary<Variant> {
  return fc.constantFrom(...seeds(registry, type, fixtures)).chain(([fixture, data]) => {
    const keys = keyPaths(data)
    const strings = stringPaths(data)
    const arrays = arrayPaths(data)
    const flags = (n: number) => fc.array(fc.boolean(), { minLength: n, maxLength: n })
    return fc.record({ remove: flags(keys.length), empty: flags(strings.length), clear: flags(arrays.length) }).map((pick) => {
      const builder = new VariantBuilder(registry, type, fixture, data)
      strings.forEach((path, i) => pick.empty[i] && builder.try(path, "", "empty"))
      arrays.forEach((path, i) => pick.clear[i] && builder.try(path, [], "cleared"))
      // Children before parents: a removed parent would make its children's paths dangle.
      for (let i = keys.length - 1; i >= 0; i -= 1) if (pick.remove[i]) builder.try(keys[i], undefined, "removed")
      return builder.build()
    })
  })
}

/** The fixtures themselves as variants, checked before any generated data. */
export function fixtureVariants(registry: Registry, type: string, fixtures: Record<string, unknown>): Variant[] {
  return seeds(registry, type, fixtures).map(([fixture, data]) => ({ type, fixture, data, changes: [] }))
}

export function describeVariant(variant: Variant): string {
  const changes = variant.changes.length ? `, ${variant.changes.slice(0, 4).join("; ")}${variant.changes.length > 4 ? "; ..." : ""}` : ""
  return `fixture "${variant.fixture}"${changes}`
}
