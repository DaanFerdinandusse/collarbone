import { describe, expect, test } from "vitest"

import { applyOps } from "../doc/ops"
import { seeDocument } from "../doc/seen"
import { testRegistry } from "../doc/test-support/registry"
import type { Doc } from "../doc/types"
import { blockIdFor, describeOutcome, opIdFor, planSubmission, readDocumentOutput } from "./doc-tools"

const registry = testRegistry

const doc: Doc = {
  id: "d1",
  title: "Lisbon",
  seq: 2,
  blocks: [
    { id: "p1", type: "paragraph", data: { text: [{ type: "text", text: "Hello", styles: {} }] }, v: 1, by: "agent" },
    { id: "s1", type: "stay", data: { name: "Hotel Alfama", nights: 3 }, v: 2, by: "human" },
  ],
}

describe("document tools", () => {
  test("ids are derived from the tool call, so a retry submits the same thing", () => {
    expect(opIdFor("turn", "call")).toBe("turn:call")
    expect(blockIdFor("turn:call", 0)).toBe(blockIdFor("turn:call", 0))
    expect(blockIdFor("turn:call", 0)).not.toBe(blockIdFor("turn:call", 1))
    expect(blockIdFor("turn:call", 3)).toMatch(/^[A-Za-z0-9]{12}$/)
  })

  test("an invalid block is refused alone and the next block anchors to the last good one", () => {
    const plan = planSubmission(
      "write_blocks",
      { after: "p1", blocks: [{ type: "paragraph", text: "One" }, { type: "stay", name: "", nights: 0 }, { type: "paragraph", text: "Three" }] },
      { registry, doc, seen: seeDocument(doc), opId: "t:c" },
    )
    expect(plan.refused).toMatchObject([{ block: 1, reason: "invalid-data" }])
    expect(plan.ops).toHaveLength(2)
    const [first, third] = plan.ops
    expect(first).toMatchObject({ kind: "insert", after: "p1" })
    expect(third).toMatchObject({ kind: "insert", after: first.kind === "insert" ? first.block.id : null })
    const result = applyOps(doc, { opId: "t:c", actor: "agent", ops: plan.ops }, registry)
    expect(result.rejected).toEqual([])
    const output = describeOutcome("write_blocks", plan, { ...result, applied: result.applied }, { registry, doc: result.doc })
    expect(output.accepted.map((a) => a.action)).toEqual(["inserted", "inserted"])
    expect(output.rejected[0]).toMatchObject({ block: 1, reason: "invalid-data" })
    expect(output.summary).toContain("Rejected block 2")
  })

  test("update_block sends the revision the agent saw, never one from the model", () => {
    const plan = planSubmission(
      "update_block",
      { id: "s1", data: { type: "stay", name: "Hotel Baixa", nights: 2 }, expectedV: 99 },
      { registry, doc, seen: { s1: 1 }, opId: "t:c" },
    )
    expect(plan.ops).toEqual([{ kind: "update", id: "s1", data: { name: "Hotel Baixa", nights: 2 }, expectedV: 1 }])
    const result = applyOps(doc, { opId: "t:c", actor: "agent", ops: plan.ops }, registry)
    const output = describeOutcome("update_block", plan, result, { registry, doc })
    expect(output.accepted).toEqual([])
    expect(output.rejected[0]).toMatchObject({
      id: "s1",
      reason: "conflict",
      current: { id: "s1", type: "stay", v: 2, by: "human", data: { name: "Hotel Alfama", nights: 3 } },
    })
  })

  test("update_block refuses a type change with the current block", () => {
    const plan = planSubmission(
      "update_block",
      { id: "p1", data: { type: "quote", text: "Hello" } },
      { registry, doc, seen: seeDocument(doc), opId: "t:c" },
    )
    expect(plan.ops).toEqual([])
    expect(plan.refused[0]).toMatchObject({ id: "p1", reason: "type-mismatch", current: { type: "paragraph", v: 1 } })
    expect(plan.refused[0].message).toContain("remove it and write a new quote block")
  })

  test("remove and move carry what the agent saw", () => {
    const seen = { p1: 1 }
    expect(planSubmission("remove_block", { id: "p1" }, { registry, doc, seen, opId: "x" }).ops).toEqual([
      { kind: "remove", id: "p1", expectedV: 1 },
    ])
    expect(planSubmission("remove_block", { id: "s1" }, { registry, doc, seen, opId: "x" }).ops).toEqual([{ kind: "remove", id: "s1" }])
    expect(planSubmission("move_block", { id: "s1", after: null }, { registry, doc, seen, opId: "x" }).ops).toEqual([
      { kind: "move", id: "s1", after: null },
    ])
  })

  test("read_document gives the outline and every block with its data", () => {
    const output = readDocumentOutput(doc, registry)
    expect(output.outline).toContain("s1 [stay v2 by person]")
    expect(output.blocks[1]).toEqual({ id: "s1", type: "stay", v: 2, by: "human", data: { name: "Hotel Alfama", nights: 3 } })
  })

  // The person edited the stay's name while the agent worked. The agent has read the block since
  // (its seen revision is current), so only the per-field rule protects the person's text.
  const personChanges = new Map([["s1", new Set(["name"])]])

  test("a field the person changed this turn keeps their value; the rest of the update lands", () => {
    const plan = planSubmission(
      "update_block",
      { id: "s1", data: { type: "stay", name: "Hotel Old Name", nights: 4 } },
      { registry, doc, seen: seeDocument(doc), opId: "t:c", personChanges },
    )
    expect(plan.refused).toEqual([])
    expect(plan.ops).toMatchObject([{ kind: "update", id: "s1", data: { name: "Hotel Alfama", nights: 4 }, expectedV: 2 }])
    expect(plan.kept).toEqual({ id: "s1", fields: ["name"] })
    const result = applyOps(doc, { opId: "t:c", actor: "agent", ops: plan.ops }, registry)
    const output = describeOutcome("update_block", plan, result, { registry, doc })
    expect(output.kept).toEqual({ id: "s1", fields: ["name"] })
    expect(output.summary).toMatch(/their value was kept/)
    expect(result.doc.blocks[1].data).toEqual({ name: "Hotel Alfama", nights: 4 })
  })

  test("an update that would only undo the person's edit is refused as a conflict", () => {
    const plan = planSubmission(
      "update_block",
      { id: "s1", data: { type: "stay", name: "Hotel Old Name", nights: 3 } },
      { registry, doc, seen: seeDocument(doc), opId: "t:c", personChanges },
    )
    expect(plan.ops).toEqual([])
    expect(plan.refused).toMatchObject([{ id: "s1", reason: "conflict", current: { id: "s1", data: { name: "Hotel Alfama", nights: 3 } } }])
  })

  test("a block the person edited this turn is not removed; an untouched one is", () => {
    const refused = planSubmission("remove_block", { id: "s1" }, { registry, doc, seen: seeDocument(doc), opId: "t:c", personChanges })
    expect(refused.ops).toEqual([])
    expect(refused.refused).toMatchObject([{ id: "s1", reason: "conflict" }])
    const removed = planSubmission("remove_block", { id: "p1" }, { registry, doc, seen: seeDocument(doc), opId: "t:c", personChanges })
    expect(removed.ops).toMatchObject([{ kind: "remove", id: "p1" }])
  })

  test("without an edit by the person this turn, the agent's update is taken whole", () => {
    const plan = planSubmission(
      "update_block",
      { id: "s1", data: { type: "stay", name: "Hotel New", nights: 4 } },
      { registry, doc, seen: seeDocument(doc), opId: "t:c", personChanges: new Map() },
    )
    expect(plan.ops).toMatchObject([{ kind: "update", id: "s1", data: { name: "Hotel New", nights: 4 } }])
    expect(plan.kept).toBeUndefined()
  })
})
