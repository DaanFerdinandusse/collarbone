import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"

import app from "./collarbone.config"
import priceTable from "./blocks/price-table"
import { PHOTOS } from "./blocks/photos"

const { registry } = app

describe("travel app config", () => {
  test("registers exactly the nine travel blocks, in insert-menu order", () => {
    expect(registry.customTypes).toEqual([
      "cover",
      "statStrip",
      "dayHeader",
      "activity",
      "stay",
      "transport",
      "gallery",
      "priceTable",
      "note",
    ])
  })

  test.each(registry.entries.filter((entry) => entry.kind === "custom").map((entry) => [entry.type, entry] as const))(
    "every %s fixture parses and survives storage",
    (_type, entry) => {
      const fixtures = entry.definition!.fixtures as Record<string, unknown>
      expect(Object.keys(fixtures)).toEqual(expect.arrayContaining(["typical", "minimal", "extreme"]))
      for (const fixture of Object.values(fixtures)) {
        const parsed = registry.validate(entry.type, fixture)
        expect(parsed.ok, parsed.ok ? "" : parsed.message).toBe(true)
        if (!parsed.ok) continue
        expect(registry.validate(entry.type, JSON.parse(JSON.stringify(parsed.data)))).toEqual(parsed)
      }
    },
  )

  test("every fixture renders in read, print and edit mode", () => {
    const edit = { set: () => undefined, text: (field: string) => field }
    for (const entry of registry.entries) {
      if (!entry.definition) continue
      for (const fixture of Object.values(entry.definition.fixtures as Record<string, unknown>)) {
        const data = entry.schema.parse(fixture)
        for (const mode of ["read", "print"] as const) {
          expect(renderToStaticMarkup(entry.definition.Render({ data, mode, doc: { blocks: [] } }))).not.toBe("")
        }
        expect(renderToStaticMarkup(entry.definition.Render({ data, mode: "edit", edit, doc: { blocks: [] } }))).not.toBe("")
      }
    }
  })

  test("the agent instructions give the block order and list the photo library", () => {
    const { instructions } = app.agent
    const order = ["cover", "statStrip", "dayHeader", "priceTable"].map((type) => instructions.indexOf(type))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(instructions).toMatch(/1 to 4 blocks per write_blocks call/)
    expect(instructions).toMatch(/Never invent a booking reference/)
    for (const photo of PHOTOS) expect(instructions).toContain(photo.id)
  })

  test("the price table adds up its rows and shows the total per person", () => {
    const data = priceTable.schema.parse({
      currency: "EUR",
      travellers: 2,
      rows: [
        { label: "Hotel", amount: 720 },
        { label: "Train", amount: 75.5 },
        { label: "Discount", amount: -50 },
      ],
    })
    const html = renderToStaticMarkup(priceTable.Render({ data, mode: "read", doc: { blocks: [] } }))
    expect(html).toContain("€745.50")
    expect(html).toContain("€372.75 per person")
  })

  test("a photo field takes a library id or an https URL, nothing else", () => {
    const cover = { title: "T", destination: "D", startDate: "2027-05-14", endDate: "2027-05-18" }
    expect(registry.validate("cover", { ...cover, photo: "porto-ribeira" }).ok).toBe(true)
    expect(registry.validate("cover", { ...cover, photo: "https://example.com/a.jpg" }).ok).toBe(true)
    expect(registry.validate("cover", { ...cover, photo: "porto-at-night" }).ok).toBe(false)
    expect(registry.validate("cover", { ...cover, photo: "javascript:alert(1)" }).ok).toBe(false)
    expect(registry.validate("cover", { ...cover, endDate: "2027-05-01" }).ok).toBe(false)
  })
})
