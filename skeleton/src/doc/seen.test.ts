import { describe, expect, test } from "vitest"

import { applyOps } from "./ops"
import { changesSinceSeen, expectedVFor, seeBlocks, seeDocument, seeResult } from "./seen"
import { testRegistry } from "./test-support/registry"
import type { Block, Doc } from "./types"

const text = (t: string) => ({ text: [{ type: "text" as const, text: t, styles: {} }] })
const p = (id: string, v = 1): Block => ({ id, type: "paragraph", data: text(id), v, by: "agent" })
const docOf = (blocks: Block[]): Doc => ({ id: "d", title: "T", blocks, seq: 3 })

describe("revisions the agent has seen", () => {
  test("read, write, conflict and changes since", () => {
    const doc = docOf([p("a"), p("b", 4)])
    let seen = seeDocument(doc)
    expect(seen).toEqual({ a: 1, b: 4 })
    expect(expectedVFor(seen, "b")).toBe(4)
    expect(expectedVFor(seen, "zz")).toBeUndefined()

    // The person edits b; the agent then updates a, removes b with a stale revision, inserts c.
    const human = applyOps(doc, { opId: "h", actor: "human", ops: [{ kind: "update", id: "b", data: text("mine") }] }, testRegistry)
    const result = applyOps(human.doc, {
      opId: "x",
      actor: "agent",
      ops: [
        { kind: "update", id: "a", data: text("A2"), expectedV: expectedVFor(seen, "a") },
        { kind: "remove", id: "b", expectedV: expectedVFor(seen, "b") },
        { kind: "insert", block: { id: "c", type: "divider", data: {} }, after: "a" },
      ],
    }, testRegistry)
    expect(result.rejected).toMatchObject([{ reason: "conflict" }])
    seen = seeResult(seen, result)
    // Every block now matches the server: a v2 (own update), b v5 (the person's, shown on conflict), c v1.
    expect(seen).toEqual({ a: 2, b: 5, c: 1 })
    expect(changesSinceSeen(result.doc, seen)).toEqual({ changed: [], added: [], removed: [] })

    const later = applyOps(result.doc, {
      opId: "h2",
      actor: "human",
      ops: [
        { kind: "update", id: "a", data: text("person") },
        { kind: "remove", id: "c" },
        { kind: "insert", block: { id: "d", type: "divider", data: {} }, after: null },
      ],
    }, testRegistry)
    const changes = changesSinceSeen(later.doc, seen)
    expect(changes.changed.map((b) => [b.id, b.v])).toEqual([["a", 3]])
    expect(changes.added.map((b) => b.id)).toEqual(["d"])
    expect(changes.removed).toEqual(["c"])
    expect(seeBlocks(seen, changes.changed)).toEqual({ a: 3, b: 5, c: 1 })
  })

  test("an id like __proto__ is an ordinary key", () => {
    const seen = seeResult({}, {
      applied: { seq: 1, opId: "x", actor: "agent", ops: [{ kind: "insert", block: { id: "__proto__", type: "divider", data: {} }, after: null }] },
      rejected: [],
    })
    expect(expectedVFor(seen, "__proto__")).toBe(1)
    expect(Object.getPrototypeOf(seen)).toBe(Object.prototype)
    expect(JSON.parse(JSON.stringify(seen))).toEqual(seen)
  })
})
