import { sql } from "drizzle-orm"
import { integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"

import type { Block, Op, Rejected } from "../../doc/types"

export const documents = pgTable("documents", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  blocks: jsonb("blocks").$type<Block[]>().notNull().default(sql`'[]'::jsonb`),
  seq: integer("seq").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
})

/** The operation log: one row per submission, also when every op was rejected (idempotent retries). */
export const docOps = pgTable(
  "doc_ops",
  {
    docId: text("doc_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    opId: text("op_id").notNull(),
    actor: text("actor", { enum: ["agent", "human"] }).notNull(),
    ops: jsonb("ops").$type<Op[]>().notNull(),
    rejected: jsonb("rejected").$type<Rejected[]>().notNull().default(sql`'[]'::jsonb`),
    turnId: text("turn_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.docId, table.seq] }), uniqueIndex("doc_ops_doc_id_op_id").on(table.docId, table.opId)],
)
