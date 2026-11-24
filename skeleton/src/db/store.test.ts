import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"

import { replay } from "../doc/replay"
import { testRegistry } from "../doc/test-support/registry"
import type { Op, Submission } from "../doc/types"
import { createPgliteDb, getDb, pgliteDataDir, type PgliteDb } from "./client"
import { migratePglite } from "./migrate"
import { migrations } from "./migrations"
import { chats, files } from "./schema"
import { createDocStore, DocNotFoundError, type DocStore } from "./store"

let db: PgliteDb
let store: DocStore

beforeAll(async () => {
  db = await createPgliteDb()
  store = createDocStore({ db, registry: testRegistry })
})

afterAll(async () => {
  await db.$client.close()
})

const insert = (id: string, after: string | null, text = id): Op => ({
  kind: "insert",
  block: { id, type: "paragraph", data: { text } },
  after,
})

describe("document store", () => {
  test("create, get, list, rename", async () => {
    const doc = await store.createDoc({ title: "  Lisbon in May  " })
    expect(doc).toEqual({ id: doc.id, title: "Lisbon in May", blocks: [], seq: 0 })
    expect(await store.getDoc(doc.id)).toEqual(doc)
    expect(await store.getDoc("nope")).toBeNull()
    expect((await store.renameDoc(doc.id, "Porto"))?.title).toBe("Porto")
    expect(await store.renameDoc("nope", "x")).toBeNull()
    const listed = await store.listDocs()
    expect(listed.map((d) => d.id)).toContain(doc.id)
    expect(listed[0]).toMatchObject({ id: doc.id, title: "Porto", seq: 0 })
    expect(listed[0].updatedAt).toBeInstanceOf(Date)
  })

  test("submitOps applies, logs and answers a retry with the stored result", async () => {
    const doc = await store.createDoc({ id: "d-submit" })
    const sub: Submission = {
      opId: "op-1",
      actor: "agent",
      ops: [insert("a", null), { kind: "insert", block: { id: "b", type: "stay", data: { name: "" } }, after: "a" }],
    }
    const first = await store.submitOps(doc.id, sub, { turnId: "turn-1" })
    expect(first.duplicate).toBe(false)
    expect(first.applied).toMatchObject({ seq: 1, opId: "op-1", actor: "agent" })
    expect(first.applied.ops).toHaveLength(1)
    expect(first.rejected).toMatchObject([{ index: 1, reason: "invalid-data" }])

    const retry = await store.submitOps(doc.id, sub)
    expect(retry).toEqual({ ...first, duplicate: true })

    const stored = await store.getDoc(doc.id)
    expect(stored?.seq).toBe(1)
    expect(stored?.blocks).toEqual([{ id: "a", type: "paragraph", data: { text: [{ type: "text", text: "a", styles: {} }] }, v: 1, by: "agent" }])
    expect(await store.getOpsSince(doc.id, 0)).toEqual([first.applied])
    expect(await store.getOpsSince(doc.id, 1)).toEqual([])
  })

  test("a submission where every op is rejected still gets a seq", async () => {
    const doc = await store.createDoc()
    const res = await store.submitOps(doc.id, { opId: "x", actor: "agent", ops: [{ kind: "remove", id: "missing", expectedV: 1 }] })
    expect(res.applied).toEqual({ seq: 1, opId: "x", actor: "agent", ops: [] })
    expect(res.rejected[0].reason).toBe("not-found")
    expect((await store.getDoc(doc.id))?.seq).toBe(1)
  })

  test("unknown document and malformed submission fail loudly", async () => {
    await expect(store.submitOps("nope", { opId: "a", actor: "human", ops: [] })).rejects.toBeInstanceOf(DocNotFoundError)
    const doc = await store.createDoc()
    await expect(store.submitOps(doc.id, { opId: "", actor: "human", ops: [] })).rejects.toThrow()
  })

  test("a guard that throws refuses the write and rolls back", async () => {
    const doc = await store.createDoc()
    await expect(
      store.submitOps(doc.id, { opId: "g", actor: "agent", ops: [insert("a", null)] }, {
        guard: async () => {
          throw new Error("turn is no longer active")
        },
      }),
    ).rejects.toThrow("turn is no longer active")
    expect(await store.getDoc(doc.id)).toMatchObject({ seq: 0, blocks: [] })
    expect(await store.getOpsSince(doc.id, 0)).toEqual([])
  })

  test("many concurrent submissions on one document: dense seq, nothing lost, retries applied once", async () => {
    const doc = await store.createDoc({ id: "d-race" })
    const submissions: Submission[] = Array.from({ length: 40 }, (_, i) => ({
      opId: `op-${i}`,
      actor: i % 3 === 0 ? "human" : "agent",
      ops: [insert(`b${i}`, i % 2 ? null : "b0"), ...(i % 5 === 0 ? [{ kind: "update", id: "b0", data: { text: `v${i}` }, expectedV: 1 } as Op] : [])],
    }))
    // Every submission is sent twice at once (a client retry racing the original).
    const results = await Promise.all([...submissions, ...submissions].map((s) => store.submitOps(doc.id, s)))

    const final = await store.getDoc(doc.id)
    const log = await store.getOpsSince(doc.id, 0)
    expect(final?.seq).toBe(40)
    expect(log.map((e) => e.seq)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1))
    expect(new Set(log.map((e) => e.opId)).size).toBe(40)
    expect(results.filter((r) => r.duplicate)).toHaveLength(40)
    for (const s of submissions) {
      const pair = results.filter((r) => r.applied.opId === s.opId)
      expect(pair[0].applied).toEqual(pair[1].applied)
    }
    // Every insert landed exactly once, and the log replays to the stored document.
    const ids = final!.blocks.map((b) => b.id)
    expect([...ids].sort()).toEqual(submissions.map((_, i) => `b${i}`).sort())
    expect(replay({ ...final!, blocks: [], seq: 0 }, log)).toEqual(final)
  })

  test("stored blocks round-trip exactly: unicode, emoji, numbers, nested data, 200 kB", async () => {
    const doc = await store.createDoc({ title: "Lisboa 🧭 café 東京" })
    const long = "Saudade é uma palavra 🇵🇹 ".repeat(8000) // about 200 kB of UTF-8
    const res = await store.submitOps(doc.id, {
      opId: "rt",
      actor: "human",
      ops: [
        insert("u", null, "naïve façade — “quotes” 中文 עברית 👩🏽‍💻 \u2028 line\nbreak"),
        insert("big", "u", long),
        { kind: "insert", block: { id: "tip1", type: "tip", data: { tags: ["z", "a"], text: "0.1 + 0.2" } }, after: "big" },
        {
          kind: "insert",
          block: {
            id: "rich",
            type: "paragraph",
            data: { text: [{ type: "link", href: "https://例え.jp/?q=ü", content: [{ text: "x", styles: { italic: true, bold: true }, type: "text" }] }] },
          },
          after: "tip1",
        },
      ],
    })
    expect(res.rejected).toEqual([])
    const fresh = createDocStore({ db, registry: testRegistry })
    const stored = await fresh.getDoc(doc.id)
    expect(stored?.title).toBe("Lisboa 🧭 café 東京")
    // Exactly what applyOps produced; jsonb may reorder keys, which toEqual and jsonEqual ignore.
    expect(stored).toEqual(replay({ ...doc, blocks: [], seq: 0 }, [res.applied]))
    expect(JSON.stringify(stored?.blocks[1].data).length).toBeGreaterThan(200_000)
    expect(await fresh.getOpsSince(doc.id, 0)).toEqual([res.applied])
  })

  test("data jsonb cannot hold is rejected per op, and the rest of the submission lands", async () => {
    const doc = await store.createDoc({ title: "nul\u0000 and lone \ud800 surrogate" })
    expect(doc.title).toBe("nul\ufffd and lone \ufffd surrogate")
    const sub: Submission = {
      opId: "nul",
      actor: "human",
      ops: [insert("ok1", null), insert("bad1", "ok1", "a\u0000b"), insert("bad2", "ok1", "lone \udc00"), insert("ok2", "ok1")],
    }
    const res = await store.submitOps(doc.id, sub)
    expect(res.applied.ops.map((op) => (op.kind === "insert" ? op.block.id : ""))).toEqual(["ok1", "ok2"])
    expect(res.rejected.map((r) => [r.index, r.reason])).toEqual([
      [1, "invalid-data"],
      [2, "invalid-data"],
    ])
    // The rejected op is logged in a form jsonb accepts, and a retry returns the same result.
    expect(JSON.stringify(res.rejected)).not.toMatch(/\\u0000|\\udc00/)
    expect(await store.submitOps(doc.id, sub)).toEqual({ ...res, duplicate: true })
    expect((await store.getDoc(doc.id))?.blocks.map((b) => b.id)).toEqual(["ok1", "ok2"])
  })

  test("two first writes to a fresh document race: both land, seq 1 and 2", async () => {
    const doc = await store.createDoc()
    const [a, b] = await Promise.all([
      store.submitOps(doc.id, { opId: "first-a", actor: "agent", ops: [insert("a", null)] }),
      store.submitOps(doc.id, { opId: "first-b", actor: "human", ops: [insert("b", null)] }),
    ])
    expect([a.applied.seq, b.applied.seq].sort()).toEqual([1, 2])
    expect((await store.getDoc(doc.id))?.blocks.map((x) => x.id).sort()).toEqual(["a", "b"])
  })

  test("files store bytes", async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255])
    // files.chat_id references chats.id, so the file needs its chat.
    const doc = await store.createDoc()
    await db.insert(chats).values({ id: "c1", docId: doc.id })
    await db.insert(files).values({ id: "f1", chatId: "c1", name: "a.bin", mediaType: "application/octet-stream", bytes })
    const [row] = await db.select().from(files)
    expect(row.bytes).toEqual(bytes)
  })
})

describe("driver switch", () => {
  test("PGlite in a data folder: migrated once, data survives a reopen", async () => {
    const dir = await mkdtemp(join(tmpdir(), "collarbone-pg-"))
    try {
      const first = await createPgliteDb(dir)
      await createDocStore({ db: first, registry: testRegistry }).createDoc({ id: "kept", title: "Kept" })
      await first.$client.close()
      const second = await createPgliteDb(dir)
      expect(await createDocStore({ db: second, registry: testRegistry }).getDoc("kept")).toMatchObject({ title: "Kept" })
      await migratePglite(second.$client)
      const { rows } = await second.$client.query<{ tag: string }>("select tag from collarbone_migrations")
      expect(rows.map((row) => row.tag)).toEqual(migrations.map((m) => m.tag))
      // An applied migration edited afterwards fails loudly instead of being skipped.
      const edited = migrations.map((m, i) => (i === 0 ? { ...m, hash: "changed" } : m))
      await expect(migratePglite(second.$client, edited)).rejects.toThrow(/changed after it was applied/)
      await second.$client.close()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("getDb without DATABASE_URL opens one PGlite in .collarbone/pg under the cwd", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "collarbone-app-"))
    vi.stubEnv("DATABASE_URL", "")
    const spy = vi.spyOn(process, "cwd").mockReturnValue(cwd)
    try {
      const [a, b] = await Promise.all([getDb(), getDb()])
      expect(a).toBe(b)
      expect(pgliteDataDir()).toBe(join(cwd, ".collarbone", "pg"))
      const doc = await createDocStore({ db: a, registry: testRegistry }).createDoc()
      expect(doc.seq).toBe(0)
      await (a as PgliteDb).$client.close()
      delete (globalThis as Record<symbol, unknown>)[Symbol.for("collarbone.db")]
    } finally {
      spy.mockRestore()
      vi.unstubAllEnvs()
      await rm(cwd, { recursive: true, force: true })
    }
  })
})
