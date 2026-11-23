// The document store: documents and their operation log on top of the pure core (doc/ops.ts).

import { and, asc, desc, eq, gt } from "drizzle-orm"

import { newDocId } from "../doc/ids"
import { applyOps, resultOf, submissionSchema } from "../doc/ops"
import { toStorableJson } from "../doc/storable"
import type { Applied, DataValidator, Doc, LogEntry, Rejected, Submission, SubmitResult } from "../doc/types"
import type { DB, DbTx } from "./client"
import { docOps, documents } from "./schema"

export interface DocSummary {
  id: string
  title: string
  seq: number
  createdAt: Date
  updatedAt: Date
}

export interface SubmitOptions {
  /** The agent turn that wrote this submission (stored on the log row). */
  turnId?: string | null
  /**
   * Runs inside the transaction, after the document row is locked and before the ops apply.
   * Throw to refuse the write (for example: this turn is no longer the chat's active turn); the
   * transaction rolls back and the error reaches the caller.
   */
  guard?: (tx: DbTx, doc: Doc) => Promise<void>
}

export interface DocStore {
  createDoc(input?: { id?: string; title?: string }): Promise<Doc>
  getDoc(id: string): Promise<Doc | null>
  listDocs(options?: { limit?: number }): Promise<DocSummary[]>
  renameDoc(id: string, title: string): Promise<Doc | null>
  submitOps(docId: string, submission: Submission, options?: SubmitOptions): Promise<SubmitResult>
  /** Log entries with seq greater than `seq`, in seq order (what the client replays). */
  getOpsSince(docId: string, seq: number, options?: { limit?: number }): Promise<Applied[]>
}

export class DocNotFoundError extends Error {
  override name = "DocNotFoundError"
  constructor(readonly docId: string) {
    super(`Document "${docId}" does not exist.`)
  }
}

const MAX_TITLE = 200

type DocumentRow = typeof documents.$inferSelect
type DocOpRow = typeof docOps.$inferSelect

function toDoc(row: DocumentRow): Doc {
  return { id: row.id, title: row.title, blocks: row.blocks, seq: row.seq }
}

function toLogEntry(row: DocOpRow): LogEntry {
  return { seq: row.seq, opId: row.opId, actor: row.actor, ops: row.ops, rejected: row.rejected }
}

function cleanTitle(title: string): string {
  // Postgres text cannot hold NUL or a lone surrogate; slice by code point so no pair is cut.
  return [...(toStorableJson(title) as string).trim()].slice(0, MAX_TITLE).join("")
}

export function createDocStore({ db, registry }: { db: DB; registry: DataValidator }): DocStore {
  return {
    async createDoc(input = {}) {
      const [row] = await db
        .insert(documents)
        .values({ id: input.id ?? newDocId(), title: cleanTitle(input.title ?? "") })
        .returning()
      return toDoc(row)
    },

    async getDoc(id) {
      const [row] = await db.select().from(documents).where(eq(documents.id, id)).limit(1)
      return row ? toDoc(row) : null
    },

    async listDocs({ limit = 100 } = {}) {
      return db
        .select({
          id: documents.id,
          title: documents.title,
          seq: documents.seq,
          createdAt: documents.createdAt,
          updatedAt: documents.updatedAt,
        })
        .from(documents)
        .orderBy(desc(documents.updatedAt), asc(documents.id))
        .limit(limit)
    },

    async renameDoc(id, title) {
      const [row] = await db
        .update(documents)
        .set({ title: cleanTitle(title), updatedAt: new Date() })
        .where(eq(documents.id, id))
        .returning()
      return row ? toDoc(row) : null
    },

    async submitOps(docId, input, options = {}) {
      const submission = submissionSchema.parse(input) as Submission
      return db.transaction(async (tx) => {
        const [row] = await tx.select().from(documents).where(eq(documents.id, docId)).for("update")
        if (!row) throw new DocNotFoundError(docId)

        // Checked under the row lock, so two concurrent retries cannot both apply.
        const [known] = await tx
          .select()
          .from(docOps)
          .where(and(eq(docOps.docId, docId), eq(docOps.opId, submission.opId)))
          .limit(1)
        if (known) return { ...resultOf(toLogEntry(known)), duplicate: true }

        const doc = toDoc(row)
        await options.guard?.(tx, doc)
        const result = applyOps(doc, submission, registry)
        const { doc: next, applied } = result
        // Rejected ops are stored as given, and a rejected op may hold what jsonb refuses.
        const rejected = toStorableJson(result.rejected) as Rejected[]
        await tx
          .update(documents)
          .set({ blocks: next.blocks, seq: next.seq, updatedAt: new Date() })
          .where(eq(documents.id, docId))
        await tx.insert(docOps).values({
          docId,
          seq: applied.seq,
          opId: applied.opId,
          actor: applied.actor,
          ops: applied.ops,
          rejected,
          turnId: options.turnId ?? null,
        })
        return { applied, rejected, duplicate: false }
      })
    },

    async getOpsSince(docId, seq, { limit = 1000 } = {}) {
      const rows = await db
        .select()
        .from(docOps)
        .where(and(eq(docOps.docId, docId), gt(docOps.seq, seq)))
        .orderBy(asc(docOps.seq))
        .limit(limit)
      return rows.map((row) => resultOf(toLogEntry(row)).applied)
    },
  }
}
