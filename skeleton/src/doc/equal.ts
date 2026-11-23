/**
 * Equality of JSON-like values as storage sees them: key order does not matter and a key whose
 * value is `undefined` counts as absent (JSON drops it).
 */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    return typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, i) => jsonEqual(item, b[i]))
  }
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  const keysA = Object.keys(ra).filter((k) => ra[k] !== undefined)
  const keysB = Object.keys(rb).filter((k) => rb[k] !== undefined)
  if (keysA.length !== keysB.length) return false
  return keysA.every((k) => Object.prototype.hasOwnProperty.call(rb, k) && jsonEqual(ra[k], rb[k]))
}

/** Same blocks in the same order with the same type and data (revisions ignored). */
export function sameContent(
  a: readonly { id: string; type: string; data: unknown }[],
  b: readonly { id: string; type: string; data: unknown }[],
): boolean {
  return (
    a.length === b.length &&
    a.every((block, i) => {
      const other = b[i]
      return block.id === other.id && block.type === other.type && jsonEqual(block.data, other.data)
    })
  )
}
