import { describe, expect, test } from "vitest"

import { storableProblem, toStorableJson } from "./storable"

describe("storable as jsonb", () => {
  test("accepts plain JSON, including emoji and paired surrogates", () => {
    expect(storableProblem({ a: ["x", 1, 0.5, true, null, { b: "🧭 中文 👩🏽‍💻" }], skipped: undefined })).toBeNull()
  })

  test("names what jsonb would refuse or change", () => {
    expect(storableProblem({ t: "a\u0000b" })).toMatch(/data.t contains a NUL/)
    expect(storableProblem(["\ud800"])).toMatch(/data\[0\]/)
    expect(storableProblem("x\udc00")).toMatch(/broken surrogate/)
    expect(storableProblem({ n: Number.NaN })).toMatch(/finite/)
    expect(storableProblem({ n: Infinity })).toMatch(/finite/)
    expect(storableProblem([1, undefined])).toMatch(/undefined/)
    expect(storableProblem({ d: new Date(0) })).toMatch(/plain object/)
    expect(storableProblem({ big: 1n })).toMatch(/bigint/)
    expect(storableProblem({ "k\u0000": 1 })).toMatch(/key/)
  })

  test("toStorableJson repairs a copy for diagnostics", () => {
    const fixed = toStorableJson({ t: "a\u0000\ud800b", n: Number.NaN, list: [undefined, 1], f: () => 1 })
    expect(fixed).toEqual({ t: "a��b", n: null, list: [null, 1] })
    expect(storableProblem(fixed)).toBeNull()
  })
})
