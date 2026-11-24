import { describe, expect, it } from "vitest"

import { cents, formatWeeks, lineTotal, percentOf, subtotalOf, sum } from "./fields"

describe("quote money arithmetic", () => {
  it("rounds a line to whole cents", () => {
    expect(lineTotal(3, 0.1)).toBe(0.3)
    expect(lineTotal(2.5, 45.55)).toBe(113.88)
    expect(lineTotal(0.333, 100)).toBe(33.3)
  })

  it("adds amounts without floating-point dust", () => {
    expect(sum([0.1, 0.2])).toBe(0.3)
    expect(sum([])).toBe(0)
    expect(cents(1.005)).toBe(101)
  })

  it("takes a percentage in cents", () => {
    expect(percentOf(1000, 21)).toBe(210)
    expect(percentOf(33.33, 30)).toBe(10)
    expect(percentOf(0, 21)).toBe(0)
  })

  it("names weeks", () => {
    expect(formatWeeks(3, 1)).toBe("Week 3")
    expect(formatWeeks(2, 3)).toBe("Weeks 2 to 4")
  })
})

describe("subtotalOf", () => {
  const table = (rows: { quantity: number; unitPrice: number }[]) => ({ type: "lineItems", data: { rows } })

  it("adds the rows of every lineItems block and ignores other blocks", () => {
    const blocks = [
      table([{ quantity: 22, unitPrice: 62.5 }]),
      { type: "paragraph", data: { text: [] } },
      table([{ quantity: 14, unitPrice: 55 }, { quantity: 1, unitPrice: 840 }]),
    ]
    expect(subtotalOf(blocks)).toBe(2985)
  })

  it("follows an edited row and is zero without line items", () => {
    expect(subtotalOf([table([{ quantity: 18.5, unitPrice: 62.5 }])])).toBe(1156.25)
    expect(subtotalOf([table([{ quantity: 22, unitPrice: 62.5 }])])).toBe(1375)
    expect(subtotalOf([])).toBe(0)
    expect(subtotalOf(undefined)).toBe(0)
  })

  const materials = (lines: { quantity: number; unitPrice: number }[]) => ({ type: "materialsTable", data: { lines } })

  it("sums the Line_Totals of both block types in whole cents", () => {
    const blocks = [
      table([{ quantity: 3, unitPrice: 0.1 }, { quantity: 2.5, unitPrice: 45.55 }]),
      materials([{ quantity: 3, unitPrice: 0.1 }, { quantity: 0.333, unitPrice: 100 }]),
    ]
    // 0.30 + 113.88 + 0.30 + 33.30
    expect(subtotalOf(blocks)).toBe(147.78)
  })

  it("adds nothing for a materialsTable whose data does not parse", () => {
    const blocks = [
      table([{ quantity: 2, unitPrice: 10 }]),
      { type: "materialsTable", data: { lines: [{ quantity: "two", unitPrice: 5 }] } },
      { type: "materialsTable", data: null },
    ]
    expect(subtotalOf(blocks)).toBe(20)
  })

  it("is zero for an empty document", () => {
    expect(subtotalOf([])).toBe(0)
  })
})
