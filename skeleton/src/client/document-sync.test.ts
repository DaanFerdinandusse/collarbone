import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { commitSubmission, type LogState } from "../doc/ops"
import { testRegistry } from "../doc/test-support/registry"
import type { Applied, BlockContent, Doc, Submission, SubmitResult } from "../doc/types"
import { createDocumentSync, SubmitError, type DocumentSyncIO } from "./document-sync"

const text = (s: string) => ({ text: [{ type: "text", text: s, styles: {} }] })
const doc: Doc = { id: "d", title: "T", seq: 0, blocks: [{ id: "p1", type: "paragraph", data: text("One"), v: 1, by: "agent" }] }
const typed = (s: string): BlockContent[] => [{ id: "p1", type: "paragraph", data: text(s) }]

function fakeServer() {
  let state: LogState = { doc, log: [] }
  const sent: Submission[] = []
  let failNext: SubmitError | null = null
  const io: DocumentSyncIO = {
    async submit(submission) {
      sent.push(submission)
      if (failNext) {
        const error = failNext
        failNext = null
        throw error
      }
      const { state: next, result } = commitSubmission(state, submission, testRegistry)
      state = next
      return result
    },
    async opsSince(seq) {
      return state.log.filter((entry) => entry.seq > seq).map(({ rejected: _r, ...entry }): Applied => entry)
    },
  }
  return {
    io,
    sent,
    failWith: (error: SubmitError) => (failNext = error),
    commitAgent: (submission: Submission): SubmitResult => {
      const { state: next, result } = commitSubmission(state, submission, testRegistry)
      state = next
      return result
    },
    get doc() {
      return state.doc
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe("document sync", () => {
  test("edits are debounced into one submission after 400 ms of quiet; the state goes saving -> saved", async () => {
    const server = fakeServer()
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => true })
    sync.editLocal(typed("On"))
    await vi.advanceTimersByTimeAsync(300)
    sync.editLocal(typed("One!"))
    expect(sync.getSnapshot().saveState).toBe("saving")
    expect(sync.getSnapshot().dirty.has("p1")).toBe(true)
    await vi.advanceTimersByTimeAsync(399)
    expect(server.sent).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(server.sent).toHaveLength(1)
    expect(server.sent[0]).toMatchObject({ actor: "human", ops: [{ kind: "update", id: "p1", data: text("One!") }] })
    expect(sync.getSnapshot().saveState).toBe("saved")
    expect(sync.getSnapshot().doc.seq).toBe(1)
  })

  test("reporting the same blocks again is not an edit", async () => {
    const server = fakeServer()
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => true })
    const before = sync.getSnapshot()
    sync.editLocal(typed("One"))
    expect(sync.getSnapshot()).toBe(before)
  })

  test("a network failure keeps the edit in flight and resends it with the same opId", async () => {
    const server = fakeServer()
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => true, retryMs: [1_000] })
    sync.editLocal(typed("Two"))
    server.failWith(new SubmitError("network", true))
    await sync.flush()
    expect(sync.getSnapshot().saveState).toBe("error")
    expect(sync.getSnapshot().dirty.has("p1")).toBe(true)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(server.sent.map((s) => s.opId)).toEqual([server.sent[0].opId, server.sent[0].opId])
    expect(sync.getSnapshot().saveState).toBe("saved")
    expect(server.doc.blocks[0].data).toEqual(text("Two"))
  })

  test("offline: the state says so and nothing retries until the network is back", async () => {
    const server = fakeServer()
    let online = false
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => online, retryMs: [1_000] })
    sync.editLocal(typed("Offline edit"))
    server.failWith(new SubmitError("network", true))
    await sync.flush()
    expect(sync.getSnapshot().saveState).toBe("offline")
    await vi.advanceTimersByTimeAsync(10_000)
    expect(server.sent).toHaveLength(1)
    online = true
    sync.retry()
    await vi.advanceTimersByTimeAsync(0)
    expect(sync.getSnapshot().saveState).toBe("saved")
    expect(server.doc.blocks[0].data).toEqual(text("Offline edit"))
  })

  test("a 4xx is not retried: the submission leaves flight, the edit stays local and the state is an error", async () => {
    const server = fakeServer()
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => true, retryMs: [1_000] })
    sync.editLocal(typed("Bad"))
    server.failWith(new SubmitError("400", false))
    await sync.flush()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(server.sent).toHaveLength(1)
    expect(sync.getSnapshot().sync.inFlight).toEqual([])
    expect(sync.getSnapshot().saveState).toBe("error")
    expect(sync.getSnapshot().doc.blocks[0].data).toEqual(text("Bad"))
  })

  test("an entry after a gap makes it read the log; stream duplicates change nothing", async () => {
    const server = fakeServer()
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => true })
    const first = server.commitAgent({ opId: "t:c1", actor: "agent", ops: [{ kind: "insert", block: { id: "b1", type: "divider", data: {} }, after: "p1" }] })
    const second = server.commitAgent({ opId: "t:c2", actor: "agent", ops: [{ kind: "insert", block: { id: "b2", type: "divider", data: {} }, after: "b1" }] })
    sync.receive([second.applied])
    expect(sync.getSnapshot().doc.seq).toBe(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(sync.getSnapshot().doc.blocks.map((b) => b.id)).toEqual(["p1", "b1", "b2"])
    sync.receive([first.applied, second.applied])
    expect(sync.getSnapshot().doc.blocks.map((b) => b.id)).toEqual(["p1", "b1", "b2"])
    expect([...sync.getSnapshot().opIds]).toEqual(["t:c2", "t:c1"])
  })

  test("the person's edit to a block the agent removed is put back by the next save", async () => {
    const server = fakeServer()
    const sync = createDocumentSync(doc, testRegistry, server.io, { isOnline: () => true })
    sync.editLocal(typed("Mine"))
    const removed = server.commitAgent({ opId: "t:r", actor: "agent", ops: [{ kind: "remove", id: "p1", expectedV: 1 }] })
    sync.receive([removed.applied])
    expect(sync.getSnapshot().doc.blocks.map((b) => b.data)).toEqual([text("Mine")])
    await sync.flush()
    expect(server.doc.blocks.map((b) => b.data)).toEqual([text("Mine")])
    expect(sync.getSnapshot().saveState).toBe("saved")
  })

  test("a block the person typed in while the agent removed it and its neighbour stays where the person sees it", async () => {
    const two: Doc = {
      id: "d",
      title: "T",
      seq: 0,
      blocks: [
        { id: "a", type: "paragraph", data: text("A"), v: 1, by: "agent" },
        { id: "b", type: "paragraph", data: text("B"), v: 1, by: "agent" },
        { id: "c", type: "paragraph", data: text("C"), v: 1, by: "agent" },
      ],
    }
    let state: LogState = { doc: two, log: [] }
    const commit = (submission: Submission) => {
      const { state: next, result } = commitSubmission(state, submission, testRegistry)
      state = next
      return result
    }
    const io: DocumentSyncIO = {
      submit: async (submission) => commit(submission),
      opsSince: async (seq) => state.log.filter((entry) => entry.seq > seq).map(({ rejected: _r, ...entry }): Applied => entry),
    }
    const sync = createDocumentSync(two, testRegistry, io, { isOnline: () => true })
    // The agent removes b, then a. The person, who has seen neither removal, types into b.
    const removedB = commit({ opId: "t:1", actor: "agent", ops: [{ kind: "remove", id: "b", expectedV: 1 }] })
    commit({ opId: "t:2", actor: "agent", ops: [{ kind: "remove", id: "a", expectedV: 1 }] })
    sync.editLocal([
      { id: "a", type: "paragraph", data: text("A") },
      { id: "b", type: "paragraph", data: text("Mine") },
      { id: "c", type: "paragraph", data: text("C") },
    ])
    sync.receive([removedB.applied])
    // The save puts b back after a, which the server no longer has, so the server places it at the end.
    await sync.flush()
    expect(state.doc.blocks.map((block) => block.id)).toEqual(["c", "b"])
    expect(sync.getSnapshot().doc.blocks.map((block) => block.id)).toEqual(["b", "c"])
    // Nobody types again: the session still sends the move that brings the server to what the person sees.
    await vi.advanceTimersByTimeAsync(500)
    expect(state.doc.blocks.map((block) => block.id)).toEqual(["b", "c"])
    expect(state.doc.blocks[0].data).toEqual(text("Mine"))
    expect(sync.getSnapshot().saveState).toBe("saved")
  })
})
