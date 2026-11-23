// What Postgres jsonb can store exactly. JSON.stringify accepts more than jsonb does: a "\u0000"
// in a string or a lone UTF-16 surrogate makes the whole INSERT fail, which would turn one bad
// op into a failed submission (promise 5). NaN, Infinity and undefined in arrays silently become
// null, so the stored block would differ from the one that was accepted.

const BAD_CHARS = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

/** Why a value cannot be stored as jsonb exactly, or null when it can. */
export function storableProblem(value: unknown, path = "data"): string | null {
  switch (typeof value) {
    case "string":
      return BAD_CHARS.test(value) ? `${path} contains a NUL character or a broken surrogate pair.` : null
    case "number":
      return Number.isFinite(value) ? null : `${path} is not a finite number.`
    case "boolean":
      return null
    case "object": {
      if (value === null) return null
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          if (value[i] === undefined) return `${path}[${i}] is undefined.`
          const problem = storableProblem(value[i], `${path}[${i}]`)
          if (problem) return problem
        }
        return null
      }
      const proto = Object.getPrototypeOf(value) as unknown
      if (proto !== Object.prototype && proto !== null) return `${path} is not a plain object.`
      for (const [key, item] of Object.entries(value)) {
        if (BAD_CHARS.test(key)) return `${path} has a key with a NUL character or a broken surrogate pair.`
        // An undefined property is dropped by JSON, and jsonEqual treats it as absent.
        if (item === undefined) continue
        const problem = storableProblem(item, `${path}.${key}`)
        if (problem) return problem
      }
      return null
    }
    default:
      return `${path} is a ${typeof value}, which JSON cannot hold.`
  }
}

/**
 * A copy that jsonb accepts: bad characters become U+FFFD, non-finite numbers and values JSON
 * cannot hold become null. For diagnostics that are stored as given (rejected ops), never for
 * block data, which is rejected instead.
 */
export function toStorableJson(value: unknown): unknown {
  switch (typeof value) {
    case "string":
      return value.replace(new RegExp(BAD_CHARS.source, "g"), "�")
    case "number":
      return Number.isFinite(value) ? value : null
    case "boolean":
      return value
    case "object": {
      if (value === null) return null
      if (Array.isArray(value)) return value.map((item) => (item === undefined ? null : toStorableJson(item)))
      const out: Record<string, unknown> = {}
      for (const [key, item] of Object.entries(value)) {
        if (item !== undefined && typeof item !== "function" && typeof item !== "symbol") out[toStorableJson(key) as string] = toStorableJson(item)
      }
      return out
    }
    default:
      return null
  }
}
