import { asSchema } from "ai"
import { describe, expect, expectTypeOf, test } from "vitest"
import { z } from "zod"

import { defineApp } from "./define-app"
import { defineBlock, type BlockRenderProps } from "./define-block"
import { createRegistry, RegistryError } from "./registry"

const stay = defineBlock({
  type: "stay",
  title: "Stay",
  agent: { whenToUse: "One hotel for one or more nights.", avoidWhen: "A restaurant." },
  schema: z.object({ name: z.string().min(1), nights: z.number().int().min(1), note: z.string().optional() }),
  fixtures: {
    typical: { name: "Hotel Alfama", nights: 3 },
    minimal: { name: "H", nights: 1 },
    extreme: { name: "x".repeat(400), nights: 30, note: "y".repeat(2000) },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 180 },
  Render({ data }) {
    return `${data.name} ${data.nights}`
  },
})

const fixtures = { typical: { label: "a" }, minimal: { label: "b" }, extreme: { label: "c" } }
const make = (type: string, schema: z.ZodObject = z.object({ label: z.string() }), fx: Record<string, unknown> = fixtures) =>
  defineBlock({ type, title: "T", agent: { whenToUse: "w" }, schema, fixtures: fx as typeof fixtures, Render: () => null })

describe("defineBlock", () => {
  test("Render data is inferred from the schema", () => {
    expectTypeOf<Parameters<typeof stay.Render>[0]>().toEqualTypeOf<
      BlockRenderProps<{ name: string; nights: number; note?: string | undefined }>
    >()
  })
})

describe("createRegistry", () => {
  const registry = createRegistry([stay])

  test("validates custom and text block data by type", () => {
    expect(registry.validate("stay", { name: "A", nights: 2, extra: 1 })).toEqual({ ok: true, data: { name: "A", nights: 2 } })
    expect(registry.validate("stay", { name: "", nights: 2 })).toMatchObject({ ok: false, reason: "invalid-data" })
    expect(registry.validate("hotel", {})).toMatchObject({ ok: false, reason: "unknown-type" })
    expect(registry.validate("paragraph", { text: "Hi" })).toEqual({
      ok: true,
      data: { text: [{ type: "text", text: "Hi", styles: {} }] },
    })
    expect(registry.validate("paragraph", { text: [{ type: "link", href: "javascript:x", content: [] }] }).ok).toBe(false)
    expect(registry.validate("divider", {})).toEqual({ ok: true, data: {} })
  })

  test("lookups", () => {
    expect(registry.customTypes).toEqual(["stay"])
    expect(registry.entries.map((e) => e.type)).toEqual(["paragraph", "heading", "bullet", "numbered", "quote", "divider", "stay"])
    expect(registry.entry("stay")).toMatchObject({ kind: "custom", pdf: { keepTogether: true, keepWithNext: false }, skeleton: { minHeight: 180 } })
    expect(registry.definition("stay")).toBe(stay)
    expect(registry.definition("paragraph")).toBeUndefined()
    expect(registry.isText("heading")).toBe(true)
    expect(registry.has("nope")).toBe(false)
  })

  test("tool input schemas are a discriminated union on type", () => {
    const write = registry.toolInputSchemas.write_blocks
    const ok = write.parse({ after: null, blocks: [{ type: "stay", name: "A", nights: 1 }, { type: "paragraph", text: "x" }] })
    expect(ok.blocks[0]).toEqual({ type: "stay", name: "A", nights: 1 })
    expect(write.safeParse({ after: null, blocks: [] }).success).toBe(false)
    expect(write.safeParse({ after: null, blocks: [{ type: "hotel" }] }).success).toBe(false)
    // The agent is asked for 4 per call; a small overshoot is still taken, a large one is not.
    expect(write.safeParse({ after: "a", blocks: Array(5).fill({ type: "divider" }) }).success).toBe(true)
    expect(write.safeParse({ after: "a", blocks: Array(41).fill({ type: "divider" }) }).success).toBe(false)
    expect(registry.toolInputSchemas.update_block.safeParse({ id: "a", data: { type: "heading", text: "T", level: 1 } }).success).toBe(true)

    const item = { type: "stay", name: "A", nights: 1 }
    expect(registry.itemToBlock(item)).toEqual({ type: "stay", data: { name: "A", nights: 1 } })
    expect(registry.blockToItem(registry.itemToBlock(item))).toEqual(item)

    // The AI SDK converts with io: "input"; the schema must be representable.
    const json = z.toJSONSchema(write, { io: "input" }) as { properties: Record<string, unknown> }
    expect(Object.keys(json.properties)).toEqual(["after", "blocks"])
  })

  test("every tool schema converts to JSON Schema exactly as the AI SDK does it", async () => {
    const withList = createRegistry([
      stay,
      make("tags", z.object({ label: z.string(), tags: z.array(z.string()).default([]) }), {
        typical: { label: "a", tags: ["x"] },
        minimal: { label: "b" },
        extreme: { label: "c", tags: ["y", "z"] },
      }),
    ])
    for (const [name, schema] of Object.entries(withList.toolInputSchemas)) {
      const json = (await asSchema(schema).jsonSchema) as { type?: string }
      expect(json.type, name).toBe("object")
    }
    const write = (await asSchema(withList.toolInputSchemas.write_blocks).jsonSchema) as {
      properties: { blocks: { items: { anyOf?: unknown[]; oneOf?: unknown[] } } }
    }
    const variants = write.properties.blocks.items.anyOf ?? write.properties.blocks.items.oneOf ?? []
    expect(variants).toHaveLength(withList.entries.length)
  })

  test("preview keeps the fields of a streaming block that already parse", () => {
    expect(registry.preview("stay", { name: "Hotel Al" })).toEqual({ data: { name: "Hotel Al" }, complete: false })
    expect(registry.preview("stay", { name: "", nights: 0 })).toEqual({ data: {}, complete: false })
    expect(registry.preview("stay", { name: "H", nights: 2 })).toEqual({ data: { name: "H", nights: 2 }, complete: true })
    expect(registry.preview("stay", null)).toEqual({ data: {}, complete: false })
    expect(registry.preview("paragraph", { text: "Hel" })).toEqual({
      data: { text: [{ type: "text", text: "Hel", styles: {} }] },
      complete: true,
    })
    expect(registry.preview("hotel", {})).toBeNull()
    const list = createRegistry([
      make("list", z.object({ title: z.string().min(1), items: z.array(z.object({ name: z.string(), n: z.number() })).optional() }), {
        typical: { title: "a" },
        minimal: { title: "b" },
        extreme: { title: "c" },
      }),
    ])
    // The last item is still streaming: the complete ones show, the half one waits.
    expect(list.preview("list", { items: [{ name: "a", n: 1 }, { name: "b" }] })).toEqual({
      data: { items: [{ name: "a", n: 1 }] },
      complete: false,
    })
  })

  test("the catalog lists every block with when to use it", () => {
    expect(registry.catalog).toContain("- stay: Stay: One hotel for one or more nights. Not for: A restaurant.")
    expect(registry.catalog).toContain("- paragraph:")
  })

  test("fails loudly on duplicate types, reserved names and bad fixtures", () => {
    expect(() => createRegistry([stay, stay])).toThrow(/registered twice/)
    for (const name of ["paragraph", "heading", "image", "ghost", "ghostCard", "Stay", "day-header", ""]) {
      expect(() => createRegistry([make(name)]), name).toThrow(RegistryError)
    }
    expect(() => createRegistry([make("card", undefined, { typical: { label: "a" }, minimal: { label: "b" } })])).toThrow(/extreme/)
    expect(() => createRegistry([make("card", undefined, { ...fixtures, extreme: { label: 5 } })])).toThrow(/does not satisfy/)
    expect(() => createRegistry([make("card", z.object({ type: z.string() }))])).toThrow(/named "type"/)
    // A .catch() stores a stand-in for invalid data, at any depth.
    expect(() => createRegistry([make("card", z.object({ label: z.string().catch("") }))])).toThrow(/schema.label uses .catch/)
    expect(() =>
      createRegistry([make("card", z.object({ label: z.string(), rows: z.array(z.object({ n: z.number().catch(0) })).optional() }))]),
    ).toThrow(/schema.rows.n uses .catch/)
    expect(() =>
      createRegistry([make("card", z.object({ when: z.date() }), { typical: { when: new Date(0) }, minimal: { when: new Date(0) }, extreme: { when: new Date(0) } })]),
    ).toThrow(/survive storage/)
  })

  test("defineApp builds the registry when the config is imported", () => {
    const app = defineApp({ name: "Travel", agent: { role: "r", instructions: "i" }, blocks: [stay] })
    expect(app.registry.customTypes).toEqual(["stay"])
    expect(() => defineApp({ name: "X", agent: { role: "r", instructions: "i" }, blocks: [stay, stay] })).toThrow(RegistryError)
  })
})
