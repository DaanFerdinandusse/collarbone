import { describe, expect, test } from "vitest"

import { createClientSync, dirtyIds, editLocal, missingSince, receive, takeFlush } from "./client-sync"
import { applyOps } from "./ops"
import { testRegistry } from "./test-support/registry"
import type { Block, Doc, Op } from "./types"

const text = (t: string) => ({ text: [{ type: "text" as const, text: t, styles: {} }] })
const p = (id: string, t: string, v = 1): Block => ({ id, type: "paragraph", data: text(t), v, by: "agent" })
const server = (blocks: Block[]): Doc => ({ id: "d", title: "T", blocks, seq: 0 })

function agent(doc: Doc, opId: string, ops: Op[]) {
  return applyOps(doc, { opId, actor: "agent", ops }, testRegistry)
}

describe("client sync", () => {
  test("an agent update to a block the person is typing in does not reach the editor", () => {
    const doc = server([p("a", "A"), p("b", "B")])
    let client = createClientSync(doc)
    client = editLocal(client, [{ ...p("a", "A typed") }, p("b", "B")])
    expect([...dirtyIds(client)]).toEqual(["a"])

    const res = agent(doc, "x", [
      { kind: "update", id: "a", data: text("agent"), expectedV: 1 },
      { kind: "update", id: "b", data: text("agent B"), expectedV: 1 },
    ])
    client = receive(client, [res.applied])
    expect(client.local.map((b) => b.data)).toEqual([text("A typed"), text("agent B")])

    // The person's op then settles it on the server, and the client takes the server's block.
    const flush = takeFlush(client, "h1", testRegistry)
    expect(flush.submission?.ops).toEqual([{ kind: "update", id: "a", data: text("A typed") }])
    const ack = applyOps(res.doc, flush.submission!, testRegistry)
    client = receive(flush.state, [ack.applied])
    expect(client.base).toEqual(ack.doc)
    expect(client.local).toEqual(ack.doc.blocks)
    expect(dirtyIds(client).size).toBe(0)
  })

  test("an in-flight edit typed back to the old text still wins over an agent update", () => {
    const doc = server([p("a", "A")])
    let client = editLocal(createClientSync(doc), [p("a", "A1")])
    client = takeFlush(client, "h1", testRegistry).state
    client = editLocal(client, [p("a", "A")]) // typed back; equals the base again
    const res = agent(doc, "x", [{ kind: "update", id: "a", data: text("agent"), expectedV: 1 }])
    client = receive(client, [res.applied])
    expect(client.local[0].data).toEqual(text("A"))
  })

  test("a dirty block the agent removed is put back, in place", () => {
    const doc = server([p("a", "A"), p("b", "B"), p("c", "C")])
    let client = editLocal(createClientSync(doc), [p("a", "A"), p("b", "B typed"), p("c", "C")])
    const res = agent(doc, "x", [{ kind: "remove", id: "b", expectedV: 1 }])
    client = receive(client, [res.applied])
    expect(client.local.map((b) => b.id)).toEqual(["a", "b", "c"])
    expect(takeFlush(client, "h1", testRegistry).submission?.ops).toEqual([
      { kind: "insert", block: { id: "b", type: "paragraph", data: text("B typed") }, after: "a" },
    ])
  })

  test("entries beyond a gap wait; duplicates and replays change nothing", () => {
    const doc = server([p("a", "A")])
    const one = agent(doc, "x1", [{ kind: "insert", block: { id: "b", type: "divider", data: {} }, after: "a" }])
    const two = agent(one.doc, "x2", [{ kind: "remove", id: "a", expectedV: 1 }])
    let client = receive(createClientSync(doc), [two.applied])
    expect(client.base.seq).toBe(0)
    expect(missingSince(client)).toBe(0)
    client = receive(client, [one.applied, one.applied])
    expect(client.base).toEqual(two.doc)
    expect(missingSince(client)).toBeNull()
    expect(receive(client, [one.applied, two.applied]).local).toEqual(client.local)
  })

  test("data that does not validate yet stays local and dirty", () => {
    const doc = server([])
    const client = editLocal(createClientSync(doc), [{ id: "s", type: "stay", data: { name: "", nights: 1 } }])
    const flush = takeFlush(client, "h1", testRegistry)
    expect(flush.submission).toBeNull()
    expect(dirtyIds(flush.state).has("s")).toBe(true)
  })

  test("ghost blocks in the editor are never part of the intent", () => {
    const doc = server([p("a", "A")])
    const client = editLocal(createClientSync(doc), [p("a", "A"), { id: "ghost-call1-0", type: "paragraph", data: text("") }])
    expect(client.local.map((b) => b.id)).toEqual(["a"])
    expect(takeFlush(client, "h1", testRegistry).submission).toBeNull()
  })
})
