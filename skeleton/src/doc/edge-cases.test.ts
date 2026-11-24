// Targeted sequences the generators reach rarely or never (review of the document core).
import { describe, expect, test } from "vitest"

import { createClientSync, editLocal, receive, takeFlush } from "./client-sync"
import { diffDocs } from "./diff"
import { applyOps, commitSubmission, MAX_OPS_PER_SUBMISSION, submissionSchema, type LogState } from "./ops"
import { replay } from "./replay"
import { testRegistry } from "./test-support/registry"
import type { Block, BlockContent, Doc, Op, Submission } from "./types"

const text = (t: string) => ({ text: [{ type: "text" as const, text: t, styles: {} }] })
const p = (id: string, t = id, v = 1, by: Block["by"] = "agent"): Block => ({ id, type: "paragraph", data: text(t), v, by })
const docOf = (blocks: Block[], seq = 0): Doc => ({ id: "d", title: "T", blocks, seq })
const ins = (id: string, after: string | null, t = id): Op => ({ kind: "insert", block: { id, type: "paragraph", data: { text: t } }, after })
const ids = (doc: Doc) => doc.blocks.map((b) => b.id)
const apply = (doc: Doc, actor: Submission["actor"], ops: Op[]) => applyOps(doc, { opId: "s", actor, ops }, testRegistry)

describe("one submission touching the same block twice", () => {
  test("remove then update the same block: the update is not-found, the remove stands", () => {
    const doc = docOf([p("a"), p("b")])
    for (const actor of ["agent", "human"] as const) {
      const res = apply(doc, actor, [
        { kind: "remove", id: "a", expectedV: 1 },
        { kind: "update", id: "a", data: text("x"), expectedV: 1 },
      ])
      expect(ids(res.doc)).toEqual(["b"])
      expect(res.applied.ops).toEqual([{ kind: "remove", id: "a" }])
      expect(res.rejected).toMatchObject([{ index: 1, reason: "not-found" }])
    }
  })

  test("agent update twice with the same expectedV: the second is a conflict", () => {
    const res = apply(docOf([p("a")]), "agent", [
      { kind: "update", id: "a", data: text("1"), expectedV: 1 },
      { kind: "update", id: "a", data: text("2"), expectedV: 1 },
    ])
    expect(res.doc.blocks[0]).toMatchObject({ data: text("1"), v: 2 })
    expect(res.rejected).toMatchObject([{ index: 1, reason: "conflict", current: { v: 2 } }])
  })

  test("move to an anchor removed earlier in the same submission", () => {
    const doc = docOf([p("a"), p("b"), p("c")])
    const ops: Op[] = [
      { kind: "remove", id: "b", expectedV: 1 },
      { kind: "move", id: "a", after: "b" },
    ]
    const human = apply(doc, "human", ops)
    expect(ids(human.doc)).toEqual(["c", "a"]) // the person's block goes to the end
    expect(human.applied.ops[1]).toEqual({ kind: "move", id: "a", after: "c" })
    const agent = apply(doc, "agent", ops)
    expect(ids(agent.doc)).toEqual(["a", "c"])
    expect(agent.rejected).toMatchObject([{ index: 1, reason: "anchor-missing" }])
    expect(agent.rejected[0].outline).toContain("c [paragraph v1]")
  })

  test("insert after a block inserted earlier in the same submission", () => {
    for (const actor of ["agent", "human"] as const) {
      const res = apply(docOf([p("a")]), actor, [ins("x", "a"), ins("y", "x"), ins("z", null)])
      expect(ids(res.doc)).toEqual(["z", "a", "x", "y"])
      expect(res.rejected).toEqual([])
    }
  })

  test("remove then insert with the same id (a retype) starts again at v1", () => {
    const res = apply(docOf([p("a", "A", 4, "human"), p("b")]), "human", [
      { kind: "remove", id: "a" },
      { kind: "insert", block: { id: "a", type: "divider", data: {} }, after: null },
    ])
    expect(res.doc.blocks[0]).toEqual({ id: "a", type: "divider", data: {}, v: 1, by: "human" })
  })

  test("a human move of the last block after a missing anchor keeps it last", () => {
    const res = apply(docOf([p("a"), p("b")]), "human", [{ kind: "move", id: "b", after: "gone" }])
    expect(ids(res.doc)).toEqual(["a", "b"])
    expect(res.applied.ops).toEqual([{ kind: "move", id: "b", after: "a" }])
  })
})

describe("person and agent racing on one block", () => {
  test("human remove lands after an agent update; agent update after a human remove is not-found", () => {
    const doc = docOf([p("a")])
    const agentFirst = apply(doc, "agent", [{ kind: "update", id: "a", data: text("agent"), expectedV: 1 }])
    const thenHuman = apply(agentFirst.doc, "human", [{ kind: "remove", id: "a", expectedV: 1 }])
    expect(thenHuman.doc.blocks).toEqual([])
    expect(thenHuman.rejected).toEqual([])

    const humanFirst = apply(doc, "human", [{ kind: "remove", id: "a" }])
    const thenAgent = apply(humanFirst.doc, "agent", [{ kind: "update", id: "a", data: text("agent"), expectedV: 1 }])
    expect(thenAgent.doc.blocks).toEqual([])
    expect(thenAgent.rejected).toMatchObject([{ reason: "not-found" }])
  })

  test("an agent op without expectedV never changes an existing block", () => {
    const res = apply(docOf([p("a")]), "agent", [
      { kind: "update", id: "a", data: text("x") },
      { kind: "remove", id: "a" },
    ])
    expect(res.doc.blocks).toEqual([p("a")])
    expect(res.rejected.map((r) => r.reason)).toEqual(["conflict", "conflict"])
  })
})

describe("log and replay", () => {
  test("a duplicate opId with different ops returns the first result and applies nothing new", () => {
    let state: LogState = { doc: docOf([]), log: [] }
    state = commitSubmission(state, { opId: "same", actor: "human", ops: [ins("a", null)] }, testRegistry).state
    const again = commitSubmission(state, { opId: "same", actor: "human", ops: [ins("b", null)] }, testRegistry)
    expect(again.state).toBe(state)
    expect(again.result.duplicate).toBe(true)
    expect(again.result.applied.ops).toEqual([{ kind: "insert", block: { id: "a", type: "paragraph", data: text("a") }, after: null }])
  })

  test("replay skips entries at or below doc.seq even when they come first and out of order", () => {
    const d0 = docOf([p("a")])
    const e1 = apply(d0, "agent", [{ kind: "update", id: "a", data: text("1"), expectedV: 1 }])
    const e2 = apply(e1.doc, "agent", [{ kind: "update", id: "a", data: text("2"), expectedV: 2 }])
    const e3 = apply(e2.doc, "agent", [{ kind: "update", id: "a", data: text("3"), expectedV: 3 }])
    // A client already at seq 2 replays the stream from its start, in a scrambled order.
    const replayed = replay(e2.doc, [e3.applied, e1.applied, e2.applied, e1.applied])
    expect(replayed).toEqual(e3.doc)
    expect(replayed.blocks[0].v).toBe(4) // each update counted exactly once
    // An entry below doc.seq alone never re-applies.
    expect(replay(e2.doc, [e1.applied])).toBe(e2.doc)
  })
})

describe("diff edge cases", () => {
  const content = (blocks: Block[]): BlockContent[] => blocks.map(({ id, type, data }) => ({ id, type, data }))

  test("empty and one-block documents", () => {
    expect(diffDocs([], [])).toEqual([])
    expect(diffDocs([p("a")], [p("a")])).toEqual([])
    expect(diffDocs([], [p("a")])).toEqual([{ kind: "insert", block: content([p("a")])[0], after: null }])
    expect(diffDocs([p("a")], [])).toEqual([{ kind: "remove", id: "a" }])
  })

  test("only moves: a reversal of n blocks is n - 1 moves and reproduces the order", () => {
    const blocks = Array.from({ length: 8 }, (_, i) => p(`b${i}`))
    const reversed = [...blocks].reverse()
    const ops = diffDocs(blocks, reversed)
    expect(ops.every((op) => op.kind === "move")).toBe(true)
    expect(ops).toHaveLength(7)
    expect(ids(apply(docOf(blocks), "human", ops).doc)).toEqual(reversed.map((b) => b.id))
  })

  test("a block moved from the end to the top is one move", () => {
    const blocks = [p("a"), p("b"), p("c"), p("d")]
    expect(diffDocs(blocks, [p("d"), p("a"), p("b"), p("c")])).toEqual([{ kind: "move", id: "d", after: null }])
  })

  test("a type change in place is remove + insert with the same id, and applies cleanly", () => {
    const base = [p("a"), p("b"), p("c")]
    const next: BlockContent[] = [p("a"), { id: "b", type: "divider", data: {} }, p("c")]
    const ops = diffDocs(base, next)
    expect(ops).toEqual([
      { kind: "remove", id: "b" },
      { kind: "insert", block: { id: "b", type: "divider", data: {} }, after: "a" },
    ])
    const res = apply(docOf(base), "human", ops)
    expect(res.rejected).toEqual([])
    expect(content(res.doc.blocks)).toEqual(next.map(({ id, type, data }) => ({ id, type, data })))
  })
})

describe("client flush with data that does not validate yet", () => {
  test("a block anchored after a not-yet-valid new block is sent at its place, not at the end", () => {
    const doc = docOf([p("a"), p("z")])
    const local: BlockContent[] = [
      p("a"),
      { id: "s", type: "stay", data: { name: "", nights: 1 } }, // still being typed: invalid
      p("t", "after the stay"),
      p("z"),
    ]
    const flush = takeFlush(editLocal(createClientSync(doc), local), "h1", testRegistry)
    expect(flush.submission?.ops).toEqual([{ kind: "insert", block: { id: "t", type: "paragraph", data: text("after the stay") }, after: "a" }])
    const res = applyOps(doc, flush.submission!, testRegistry)
    expect(ids(res.doc)).toEqual(["a", "t", "z"])

    // Once the stay is valid it goes in between, and everything converges.
    let client = receive(flush.state, [res.applied])
    client = editLocal(client, [p("a"), { id: "s", type: "stay", data: { name: "Hotel", nights: 1 } }, p("t", "after the stay"), p("z")])
    const second = takeFlush(client, "h2", testRegistry)
    const done = applyOps(res.doc, second.submission!, testRegistry)
    expect(ids(done.doc)).toEqual(["a", "s", "t", "z"])
    client = receive(second.state, [done.applied])
    expect(client.local).toEqual(done.doc.blocks)
  })

  test("a move after a not-yet-valid new block is sent after the nearest valid block", () => {
    const doc = docOf([p("a"), p("b"), p("z")])
    const local: BlockContent[] = [p("a"), { id: "s", type: "stay", data: { name: "", nights: 1 } }, p("z"), p("b")]
    const flush = takeFlush(editLocal(createClientSync(doc), local), "h1", testRegistry)
    const res = applyOps(doc, flush.submission!, testRegistry)
    expect(ids(res.doc)).toEqual(["a", "z", "b"])
  })
})

describe("boundaries", () => {
  test("an unknown actor is refused, never treated as the person", () => {
    const bad = { opId: "s", actor: "Human", ops: [] } as unknown as Submission
    expect(() => applyOps(docOf([]), bad, testRegistry)).toThrow(/unknown actor/)
  })

  test("data jsonb would refuse is rejected per op (NUL, lone surrogate), siblings land", () => {
    const res = apply(docOf([]), "agent", [ins("a", null, "fine"), ins("b", "a", "nul \u0000"), ins("c", "a", "lone \ud83d")])
    expect(ids(res.doc)).toEqual(["a"])
    expect(res.rejected.map((r) => [r.index, r.reason])).toEqual([
      [1, "invalid-data"],
      [2, "invalid-data"],
    ])
    expect(res.rejected[0].message).toMatch(/NUL/)
  })

  test("a paste larger than one submission is flushed in parts that converge", () => {
    const doc = docOf([p("a")])
    const pasted: BlockContent[] = [p("a"), ...Array.from({ length: 1200 }, (_, i) => p(`n${i}`))]
    let client = editLocal(createClientSync(doc), pasted)
    let server = doc
    const sizes: number[] = []
    for (let i = 0; ; i++) {
      const flush = takeFlush(client, `h${i}`, testRegistry)
      client = flush.state
      if (!flush.submission) break
      sizes.push(flush.submission.ops.length)
      expect(submissionSchema.safeParse(flush.submission).success).toBe(true)
    }
    expect(sizes).toEqual([MAX_OPS_PER_SUBMISSION, MAX_OPS_PER_SUBMISSION, 200])
    for (const { opId, ops } of client.inFlight) {
      const res = applyOps(server, { opId, actor: "human", ops: [...ops] }, testRegistry)
      expect(res.rejected).toEqual([])
      server = res.doc
      client = receive(client, [res.applied])
    }
    expect(ids(server)).toEqual(pasted.map((b) => b.id))
    expect(client.local).toEqual(server.blocks)
  })
})

describe("size", () => {
  const big = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => p(`${prefix}${i}`, `${prefix} block ${i} `.repeat(4)))

  test("500 blocks: diff, applyOps and client receive stay fast", () => {
    const base = big(500, "b")
    const shuffled = [...base].sort((x, y) => ((x.id.length * 7919 + Number(x.id.slice(1)) * 104729) % 997) - ((y.id.length * 7919 + Number(y.id.slice(1)) * 104729) % 997))
    const edited = shuffled.map((b, i) => (i % 3 === 0 ? { ...b, data: text(`edited ${i}`) } : b))
    const next = [...edited.slice(0, 250), ...big(250, "n"), ...edited.slice(250)]

    let t = performance.now()
    const ops = diffDocs(base, next)
    const diffMs = performance.now() - t
    t = performance.now()
    const res = apply(docOf(base), "human", ops)
    const applyMs = performance.now() - t
    expect(res.rejected).toEqual([])
    expect(ids(res.doc)).toEqual(next.map((b) => b.id))

    // A client with 750 blocks of unsent edits receives 20 agent entries one by one.
    let client = editLocal(createClientSync(docOf(base)), next)
    let server = docOf(base)
    t = performance.now()
    for (let i = 0; i < 20; i++) {
      const step = applyOps(server, { opId: `a${i}`, actor: "agent", ops: [ins(`x${i}`, null)] }, testRegistry)
      server = step.doc
      client = receive(client, [step.applied])
    }
    const receiveMs = performance.now() - t
    expect(client.local).toHaveLength(770)

    // Wall-clock bounds, so they are wide: on a quiet machine these take about 10, 30 and 700 ms, and the
    // suite must not fail because forty test workers or a build run beside it. A quadratic regression still
    // overshoots them.
    expect(diffMs).toBeLessThan(1000)
    expect(applyMs).toBeLessThan(2500)
    expect(receiveMs).toBeLessThan(8000)
  })
})
