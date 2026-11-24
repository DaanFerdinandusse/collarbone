import { describe, expect, test } from "vitest"

import { applyOps, changedFields, commitSubmission, personChangedFields } from "./ops"
import { replay } from "./replay"
import { testRegistry } from "./test-support/registry"
import type { Block, Doc, Op } from "./types"

const para = (id: string, text: string, v = 1, by: Block["by"] = "agent"): Block => ({
  id,
  type: "paragraph",
  data: { text: [{ type: "text", text, styles: {} }] },
  v,
  by,
})

const doc = (...blocks: Block[]): Doc => ({ id: "d", title: "T", blocks, seq: 4 })

const apply = (d: Doc, actor: "agent" | "human", ops: unknown[]) =>
  applyOps(d, { opId: "o", actor, ops: ops as Op[] }, testRegistry)

describe("applyOps", () => {
  test("inserts at the top, after an anchor, and stores parsed data", () => {
    const res = apply(doc(para("a", "A")), "agent", [
      { kind: "insert", block: { id: "b", type: "paragraph", data: { text: "B" } }, after: "a" },
      { kind: "insert", block: { id: "z", type: "heading", data: { text: "Z" } }, after: null },
    ])
    expect(res.rejected).toEqual([])
    expect(res.doc.blocks.map((b) => b.id)).toEqual(["z", "a", "b"])
    expect(res.doc.blocks[0].data).toEqual({ text: [{ type: "text", text: "Z", styles: {} }], level: 2 })
    expect(res.doc.seq).toBe(5)
    expect(res.applied.seq).toBe(5)
    expect(res.doc.blocks[2]).toMatchObject({ v: 1, by: "agent" })
  })

  test("one bad block never wipes the rest", () => {
    const res = apply(doc(), "agent", [
      { kind: "insert", block: { id: "a", type: "stay", data: { name: "Alfama", nights: 2 } }, after: null },
      { kind: "insert", block: { id: "b", type: "stay", data: { name: "", nights: 0 } }, after: "a" },
      { kind: "insert", block: { id: "c", type: "tip", data: { text: "Go early" } }, after: "a" },
    ])
    expect(res.doc.blocks.map((b) => b.id)).toEqual(["a", "c"])
    expect(res.rejected).toHaveLength(1)
    expect(res.rejected[0]).toMatchObject({ index: 1, reason: "invalid-data" })
    expect(res.doc.blocks[1].data).toEqual({ text: "Go early", tags: [] })
  })

  test("an agent update on a stale revision is a conflict carrying the current block", () => {
    const current = para("a", "mine", 3, "human")
    const before = doc(current)
    const res = apply(before, "agent", [{ kind: "update", id: "a", data: { text: "theirs" }, expectedV: 2 }])
    expect(res.applied.ops).toEqual([])
    expect(res.rejected[0]).toMatchObject({ reason: "conflict", current })
    expect(res.doc.blocks).toEqual(before.blocks)
    expect(before.blocks[0]).toBe(current)
  })

  test("the person wins: a human update ignores expectedV", () => {
    const res = apply(doc(para("a", "x", 3)), "human", [{ kind: "update", id: "a", data: { text: "y" }, expectedV: 1 }])
    expect(res.rejected).toEqual([])
    expect(res.doc.blocks[0]).toMatchObject({ v: 4, by: "human" })
  })

  test("a person's update records the fields it changed; the agent's does not", () => {
    const stay: Block = { id: "s", type: "stay", data: { name: "Casa", nights: 3 }, v: 1, by: "agent" }
    const human = apply(doc(stay), "human", [{ kind: "update", id: "s", data: { name: "Casa do Largo", nights: 3 }, changed: ["nights"] }])
    // Computed here, never taken from the submission.
    expect(human.applied.ops).toEqual([{ kind: "update", id: "s", data: { name: "Casa do Largo", nights: 3 }, changed: ["name"] }])
    const agent = apply(doc(stay), "agent", [{ kind: "update", id: "s", data: { name: "Casa Nova", nights: 3 }, expectedV: 1 }])
    expect(agent.applied.ops[0]).not.toHaveProperty("changed")
    expect(changedFields({ a: 1, b: [1], c: "x" }, { a: 1, b: [2], d: true })).toEqual(["b", "c", "d"])
    expect(personChangedFields([human.applied, agent.applied, { ...human.applied, seq: 9, ops: [{ kind: "update", id: "s", data: {}, changed: ["nights"] }] }])).toEqual(
      new Map([["s", new Set(["name", "nights"])]]),
    )
  })

  test("missing anchor: the agent gets the outline, the person's block goes to the end", () => {
    const d = doc(para("a", "A"), para("b", "B"))
    const agent = apply(d, "agent", [{ kind: "insert", block: { id: "c", type: "divider", data: {} }, after: "zz" }])
    expect(agent.rejected[0].reason).toBe("anchor-missing")
    expect(agent.rejected[0].outline).toContain("a [paragraph v1] A")
    const human = apply(d, "human", [{ kind: "insert", block: { id: "c", type: "divider", data: {} }, after: "zz" }])
    expect(human.doc.blocks.map((b) => b.id)).toEqual(["a", "b", "c"])
    expect(human.applied.ops[0]).toEqual({ kind: "insert", block: { id: "c", type: "divider", data: {} }, after: "b" })
  })

  test("ghost ids and duplicate ids are rejected", () => {
    const res = apply(doc(para("a", "A")), "human", [
      { kind: "insert", block: { id: "ghost-t1-0", type: "divider", data: {} }, after: null },
      { kind: "insert", block: { id: "a", type: "divider", data: {} }, after: null },
      { kind: "insert", block: { id: "b", type: "divider", data: {} }, after: "ghost-t1-0" },
    ])
    expect(res.rejected.map((r) => r.reason)).toEqual(["ghost-id", "duplicate-id", "ghost-id"])
    expect(res.doc.blocks.map((b) => b.id)).toEqual(["a"])
  })

  test("move keeps the revision and resolves the anchor", () => {
    const res = apply(doc(para("a", "A"), para("b", "B"), para("c", "C")), "agent", [
      { kind: "move", id: "a", after: "c" },
      { kind: "move", id: "c", after: null },
    ])
    expect(res.doc.blocks.map((b) => `${b.id}${b.v}`)).toEqual(["c1", "b1", "a1"])
  })

  test("replaying the applied entry reproduces the server document", () => {
    const d = doc(para("a", "A"))
    const res = apply(d, "human", [
      { kind: "insert", block: { id: "b", type: "tip", data: { text: "t" } }, after: "missing" },
      { kind: "update", id: "a", data: { text: "A2" } },
      { kind: "move", id: "a", after: "b" },
    ])
    expect(replay(d, [res.applied])).toEqual(res.doc)
    expect(replay(replay(d, [res.applied]), [res.applied])).toEqual(res.doc)
  })

  test("commitSubmission returns the stored result for a known opId", () => {
    const sub = { opId: "same", actor: "agent" as const, ops: [{ kind: "insert", block: { id: "a", type: "divider", data: {} }, after: null } as Op] }
    const first = commitSubmission({ doc: doc(), log: [] }, sub, testRegistry)
    const second = commitSubmission(first.state, sub, testRegistry)
    expect(second.state).toBe(first.state)
    expect(second.result).toEqual({ ...first.result, duplicate: true })
  })
})
