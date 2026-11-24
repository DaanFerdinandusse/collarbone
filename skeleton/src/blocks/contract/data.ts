// Plain-data helpers for the contract kit: paths into block data, emptiness, the stored-form round trip.

import { jsonEqual } from "../../doc/equal"
import type { Registry } from "../registry"

export type Path = readonly (string | number)[]

export const pathKey = (path: Path): string => path.join(".")

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)

/** Every path in the data, depth first, parents before children. */
export function allPaths(data: unknown, prefix: Path = []): Path[] {
  const out: Path[] = []
  if (Array.isArray(data)) {
    data.forEach((item, index) => {
      out.push([...prefix, index], ...allPaths(item, [...prefix, index]))
    })
  } else if (isRecord(data)) {
    for (const [key, value] of Object.entries(data)) out.push([...prefix, key], ...allPaths(value, [...prefix, key]))
  }
  return out
}

export function getAt(data: unknown, path: Path): unknown {
  let current = data
  for (const key of path) {
    if (Array.isArray(current) && typeof key === "number") current = current[key]
    else if (isRecord(current) && typeof key === "string") current = current[key]
    else return undefined
  }
  return current
}

/** A copy with the value at `path` replaced; `undefined` removes an object key or an array item. */
export function setAt(data: unknown, path: Path, value: unknown): unknown {
  if (path.length === 0) return value
  const [head, ...rest] = path
  if (Array.isArray(data) && typeof head === "number") {
    const copy = [...data]
    if (rest.length === 0 && value === undefined) copy.splice(head, 1)
    else copy[head] = setAt(copy[head], rest, value)
    return copy
  }
  if (isRecord(data) && typeof head === "string") {
    const copy: Record<string, unknown> = { ...data }
    if (rest.length === 0 && value === undefined) delete copy[head]
    else copy[head] = setAt(copy[head], rest, value)
    return copy
  }
  return data
}

/**
 * Nothing a reader could see: missing, null, blank strings, booleans (flags are not content), and arrays or
 * objects holding only such. A number is content.
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || typeof value === "boolean") return true
  if (typeof value === "string") return value.trim() === ""
  if (Array.isArray(value)) return value.every(isEmptyValue)
  if (isRecord(value)) return Object.values(value).every(isEmptyValue)
  return false
}

/** Every string anywhere in the data. */
export function allStrings(data: unknown): string[] {
  if (typeof data === "string") return [data]
  if (Array.isArray(data)) return data.flatMap(allStrings)
  if (isRecord(data)) return Object.values(data).flatMap(allStrings)
  return []
}

/** The parsed (stored) form of a block's data, or null when the schema rejects it. */
export function parseData(registry: Registry, type: string, data: unknown): unknown | null {
  const result = registry.validate(type, data)
  return result.ok ? result.data : null
}

/**
 * Block-contract property 1: parse, store as JSON, read back and parse again gives the same data.
 * Returns the problem, or null.
 */
export function storageProblem(registry: Registry, type: string, data: unknown): string | null {
  const first = registry.validate(type, data)
  if (!first.ok) return `does not satisfy the schema: ${first.message}`
  const stored: unknown = JSON.parse(JSON.stringify(first.data))
  if (!jsonEqual(stored, first.data)) return "changes when stored as JSON (a Date, undefined or a class instance?)"
  const second = registry.validate(type, stored)
  if (!second.ok) return `the stored form no longer parses: ${second.message}`
  if (!jsonEqual(second.data, first.data)) return "parsing the stored form changes it (a transform that is not idempotent?)"
  return null
}
