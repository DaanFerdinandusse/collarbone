// The editor adapter under any interleaving: the person types into the editor, the session engine
// (document-sync) flushes, the server commits the person's and the agent's submissions in any order,
// responses and stream entries arrive late, twice, or fail on the network and are retried. After every
// step the adapter brings the editor to the session's document (applyToEditor), as <DocumentEditor />
// does on every session change.

import fc from "fast-check"
import { expect, test } from "vitest"

import { createDocumentSync, SubmitError, type DocumentSync } from "../client/document-sync"
import { jsonEqual } from "../doc/equal"
import { commitSubmission, type LogState } from "../doc/ops"
import { dataArbs, parsed } from "../doc/test-support/arbitraries"
import { testRegistry } from "../doc/test-support/registry"
import type { Applied, Block, BlockContent, Doc, Op, Submission, SubmitResult } from "../doc/types"
import { applyToEditor, editorContent } from "./apply"
import { canonicalContent, toEditorBlock } from "./mapping"
import { createHeadlessEditor, writerOf } from "./test-support"

const EDITABLE = ["paragraph", "quote", "heading", "stay", "tip"] as const

const startDoc: Doc = {
  id: "doc1",
  title: "Test",
  seq: 0,
  blocks: [
    { id: "p1", type: "paragraph", data: parsed("paragraph", { text: "One" }), v: 1, by: "agent" },
    { id: "s1", type: "stay", data: parsed("stay", { name: "Hotel", nights: 2 }), v: 1, by: "agent" },
    { id: "q1", type: "quote", data: parsed("quote", { text: "Said" }), v: 1, by: "agent" },
    { id: "t1", type: "tip", data: parsed("tip", { text: "Go early." }), v: 1, by: "agent" },
    { id: "h1", type: "heading", data: parsed("heading", { text: "Day", level: 2 }), v: 1, by: "agent" },
  ],
}

const dataFor = (type: string) => (dataArbs[type] ?? fc.constant({})).map((data) => parsed(type, data))

const commandArb = fc.oneof(
  { weight: 5, arbitrary: fc.record({ kind: fc.constant("type" as const), target: fc.nat(), seed: fc.nat() }) },
  { weight: 2, arbitrary: fc.constant({ kind: "flush" as const }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("respond" as const), pick: fc.nat(), fail: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant({ kind: "retry" as const }) },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("agent" as const),
      action: fc.constantFrom("update" as const, "remove" as const, "insert" as const),
      target: fc.nat(),
      seed: fc.nat(),
    }),
  },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("stream" as const), duplicate: fc.boolean() }) },
)

interface Pending {
  submission: Submission
  resolve(result: SubmitResult): void
  reject(error: unknown): void
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve))

// Feature: editing-together, Property 5: A dirty block is never overwritten on the client
test("a dirty block is never overwritten on the client", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(commandArb, { minLength: 1, maxLength: 40 }), fc.integer({ min: 1, max: 2 ** 31 - 1 }), async (commands, seed) => {
      let server: LogState = { doc: startDoc, log: [] }
      const pending: Pending[] = []
      const stream: Applied[] = []
      const editor = createHeadlessEditor(testRegistry, startDoc.blocks)
      const writer = writerOf(editor)
      /** What the person last typed into each block. */
      const typed = new Map<string, unknown>()
      let random = seed

      const commit = (submission: Submission) => {
        const { state, result } = commitSubmission(server, submission, testRegistry)
        server = state
        return result
      }
      const sync: DocumentSync = createDocumentSync(
        startDoc,
        testRegistry,
        {
          submit: (submission) => new Promise((resolve, reject) => pending.push({ submission, resolve, reject })),
          opsSince: async (seq) => server.log.filter((entry) => entry.seq > seq).map(({ rejected: _r, ...entry }) => entry),
        },
        { debounceMs: 60_000, retryMs: [60_000], isOnline: () => true },
      )

      const adapt = () => {
        const snapshot = sync.getSnapshot()
        applyToEditor(writer, snapshot.doc.blocks, snapshot.dirty, testRegistry)
      }
      const check = () => {
        const snapshot = sync.getSnapshot()
        const shown = new Map(editorContent(writer, snapshot.doc.blocks).map((block) => [block.id, block]))
        for (const id of snapshot.dirty) {
          if (!typed.has(id)) continue
          const block = shown.get(id)
          expect(block, `dirty block ${id} vanished from the editor`).toBeDefined()
          expect(jsonEqual(canonicalContent(block as BlockContent).data, canonicalContent({ id, type: (block as BlockContent).type, data: typed.get(id) }).data)).toBe(true)
        }
      }

      for (const command of commands) {
        switch (command.kind) {
          case "type": {
            const editable = editorContent(writer, sync.getSnapshot().doc.blocks).filter((block) =>
              (EDITABLE as readonly string[]).includes(block.type),
            )
            if (editable.length === 0) break
            const block = editable[command.target % editable.length]
            const data = fc.sample(dataFor(block.type), { numRuns: 1, seed: command.seed })[0]
            const { id: _id, ...update } = toEditorBlock({ id: block.id, type: block.type, data }, testRegistry)
            editor.updateBlock(block.id, update as never)
            typed.set(block.id, data)
            // What <DocumentEditor /> does on the person's change.
            sync.editLocal(editorContent(writer, sync.getSnapshot().doc.blocks))
            break
          }
          case "flush":
            void sync.flush()
            break
          case "respond": {
            if (pending.length === 0) break
            const [request] = pending.splice(command.pick % pending.length, 1)
            if (command.fail) {
              // Half the failures reach the server and only the response is lost.
              if (command.pick % 2 === 0) commit(request.submission)
              request.reject(new SubmitError("network", true))
            } else {
              const result = commit(request.submission)
              stream.push(result.applied)
              request.resolve(result)
            }
            break
          }
          case "retry":
            sync.retry()
            break
          case "agent": {
            const blocks: Block[] = server.doc.blocks
            const target = blocks[command.target % Math.max(blocks.length, 1)]
            random = (random * 48271) % 2147483647
            let op: Op | null = null
            if (command.action === "insert") {
              const type = EDITABLE[random % EDITABLE.length]
              const data = fc.sample(dataFor(type), { numRuns: 1, seed: command.seed })[0]
              op = { kind: "insert", block: { id: `a${server.doc.seq}x${random % 1000}`, type, data }, after: target?.id ?? null }
            } else if (target) {
              // The agent saw the latest revision: the server accepts it, which is the hard case for the client.
              op =
                command.action === "remove"
                  ? { kind: "remove", id: target.id, expectedV: target.v }
                  : { kind: "update", id: target.id, data: fc.sample(dataFor(target.type), { numRuns: 1, seed: command.seed })[0], expectedV: target.v }
            }
            if (op) stream.push(commit({ opId: `agent-${server.doc.seq}-${random}`, actor: "agent", ops: [op] }).applied)
            break
          }
          case "stream": {
            const entry = stream.shift()
            if (!entry) break
            sync.receive([entry])
            if (command.duplicate) sync.receive([entry])
            break
          }
        }
        await settle()
        adapt()
        check()
      }

      // Drain: everything sent arrives, every entry is delivered; editor, session and server agree.
      // Every round flushes, also with nothing dirty: a log entry can leave a move that only a flush
      // sends (the session schedules that flush itself; here its debounce never fires).
      for (let round = 0; round < 6; round++) {
        await sync.catchUp()
        sync.retry()
        void sync.flush()
        await settle()
        while (pending.length > 0) {
          const request = pending.shift() as Pending
          request.resolve(commit(request.submission))
        }
        await settle()
      }
      await sync.catchUp()
      adapt()
      const snapshot = sync.getSnapshot()
      expect(snapshot.dirty.size).toBe(0)
      const editorNow = editorContent(writer, snapshot.doc.blocks).map(canonicalContent)
      const serverNow = server.doc.blocks.map((block) => canonicalContent({ id: block.id, type: block.type, data: block.data }))
      expect(editorNow).toEqual(serverNow)
      sync.dispose()
    }),
    { numRuns: 120 },
  )
})
