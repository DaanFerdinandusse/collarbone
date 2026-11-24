import { applyOps, newBlockId, newOpId, type Doc, type Op } from "@collarbone/skeleton/doc"
import { toOutline, type MockStep } from "@collarbone/skeleton/testing"
import { describe, expect, test } from "vitest"

import app from "../collarbone.config"
import script from "./travel-demo"

const { registry } = app

type Tool = keyof typeof registry.toolInputSchemas

/**
 * Plays one turn against a real document: every tool input is parsed with the registry's tool schema
 * and committed with applyOps as the agent, so a rejected op fails the test like it would fail the demo.
 */
function playTurn(doc: Doc, steps: readonly MockStep[]) {
  const calls: { tool: Tool; input: unknown }[] = []
  for (const step of steps) {
    if (!("tool" in step)) continue
    const raw = typeof step.input === "function" ? step.input({ outline: toOutline(doc), note: null }) : step.input
    const input = registry.toolInputSchemas[step.tool].parse(raw)
    calls.push({ tool: step.tool, input })
    const ops = toOps(doc, step.tool, input)
    if (ops.length === 0) continue
    const result = applyOps(doc, { opId: newOpId(), actor: "agent", ops }, registry)
    expect(result.rejected, `${step.tool} was rejected`).toEqual([])
    doc = result.doc
  }
  return { doc, calls }
}

function toOps(doc: Doc, tool: Tool, input: unknown): Op[] {
  const current = (id: string) => doc.blocks.find((block) => block.id === id)
  switch (tool) {
    case "write_blocks": {
      const { after, blocks } = registry.toolInputSchemas.write_blocks.parse(input)
      let anchor = after
      return blocks.map((item) => {
        const id = newBlockId()
        const op: Op = { kind: "insert", block: { id, ...registry.itemToBlock(item) }, after: anchor }
        anchor = id
        return op
      })
    }
    case "update_block": {
      const { id, data } = registry.toolInputSchemas.update_block.parse(input)
      expect(current(id)?.type).toBe(data.type)
      return [{ kind: "update", id, data: registry.itemToBlock(data).data, expectedV: current(id)?.v }]
    }
    case "remove_block": {
      const { id } = registry.toolInputSchemas.remove_block.parse(input)
      return [{ kind: "remove", id, expectedV: current(id)?.v }]
    }
    case "move_block": {
      const { id, after } = registry.toolInputSchemas.move_block.parse(input)
      return [{ kind: "move", id, after }]
    }
    case "read_document":
      return []
  }
}

/** Mirrors the mock model's pacing: one chunk per word of text, one per 16 characters of tool input. */
function playSeconds(steps: readonly MockStep[], doc: Doc): number {
  let ms = 0
  for (const step of steps) {
    if ("wait" in step) ms += step.wait
    else if ("say" in step) ms += (step.say.match(/\S+\s*|\s+/g)?.length ?? 0) * (step.chunkMs ?? 40)
    else {
      const input = typeof step.input === "function" ? step.input({ outline: toOutline(doc), note: null }) : step.input
      ms += Math.ceil(JSON.stringify(input).length / 16) * (step.chunkMs ?? 40)
    }
  }
  return ms / 1000
}

const empty = (): Doc => ({ id: "demo", title: "Demo", blocks: [], seq: 0 })

describe("travel-demo mock script", () => {
  test("has three turns", () => {
    expect(script.name).toBe("travel-demo")
    expect(script.turns).toHaveLength(3)
  })

  test("turn 1 builds a complete itinerary in small batches, using every block type", () => {
    const { doc, calls } = playTurn(empty(), script.turns[0])
    expect(calls.every((call) => call.tool === "write_blocks")).toBe(true)
    expect(doc.blocks.length).toBeGreaterThanOrEqual(24)
    expect(doc.blocks.length).toBeLessThanOrEqual(32)
    expect(new Set(doc.blocks.map((block) => block.type))).toEqual(new Set([...registry.customTypes, "paragraph"]))
    expect(doc.blocks[0].type).toBe("cover")
    expect(doc.blocks[1].type).toBe("statStrip")
    const days = doc.blocks
      .filter((block) => block.type === "dayHeader")
      .map((block) => (block.data as { day: number }).day)
    expect(days).toEqual([1, 2, 3, 4, 5])
  })

  test("the key figures match the price table's total", () => {
    const { doc } = playTurn(empty(), script.turns[0])
    const table = doc.blocks.find((block) => block.type === "priceTable")?.data as { rows: { amount: number }[] }
    const total = table.rows.reduce((sum, row) => sum + row.amount, 0)
    const stats = doc.blocks.find((block) => block.type === "statStrip")?.data as { stats: { value: string }[] }
    expect(stats.stats.map((stat) => stat.value)).toContain(`€${total.toLocaleString("en-GB")}`)
  })

  test("turn 1 plays in about 40 seconds", () => {
    expect(playSeconds(script.turns[0], empty())).toBeGreaterThan(34)
    expect(playSeconds(script.turns[0], empty())).toBeLessThan(46)
  })

  test("turn 2 slows day 3: two updates and one removal, found through the outline", () => {
    const built = playTurn(empty(), script.turns[0]).doc
    const { doc, calls } = playTurn(built, script.turns[1])
    expect(calls.map((call) => call.tool)).toEqual(["read_document", "update_block", "update_block", "remove_block"])
    expect(doc.blocks).toHaveLength(built.blocks.length - 1)
    const titles = doc.blocks.map((block) => (block.data as { title?: string }).title)
    expect(titles).not.toContain("Quinta da Regaleira and the initiation well")
    const pena = doc.blocks.find(
      (block) => (block.data as { title?: string }).title === "Pena Palace with a private guide",
    )
    expect(pena?.data).toMatchObject({ time: "10:30" })
    expect(pena?.v).toBe(2)
  })

  test("turn 3 answers in text only", () => {
    expect(script.turns[2].every((step) => "say" in step)).toBe(true)
  })
})
