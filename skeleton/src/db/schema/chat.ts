import type { UIMessage } from "ai"
import { sql } from "drizzle-orm"
import { index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"

import { documents } from "./documents"

/**
 * One chat per document (v1). The turn lock is `active_turn_id`; `active_run_id` is the Workflow run
 * of that turn. `messages` is the transcript the UI renders (UIMessage[]); the run's stream is only
 * the live log.
 */
export const chats = pgTable(
  "chats",
  {
    id: text("id").primaryKey(),
    docId: text("doc_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    messages: jsonb("messages").$type<UIMessage[]>().notNull().default(sql`'[]'::jsonb`),
    /** idle | running | failed */
    status: text("status", { enum: ["idle", "running", "failed"] }).notNull().default("idle"),
    activeTurnId: text("active_turn_id"),
    activeRunId: text("active_run_id"),
    stopRequestedAt: timestamp("stop_requested_at", { withTimezone: true }),
    lastError: text("last_error"),
    /** The reply of this run could not be saved; rebuild it from the run's stream. */
    pendingRunId: text("pending_run_id"),
    pendingTurnId: text("pending_turn_id"),
    pendingSince: timestamp("pending_since", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("chats_doc_id").on(table.docId)],
)

/** One row per turn (client-minted turn id), so a repeated prompt never starts a second run. */
export const chatTurns = pgTable(
  "chat_turns",
  {
    turnId: text("turn_id").primaryKey(),
    chatId: text("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    runId: text("run_id"),
    /** running | completed | stopped | failed */
    status: text("status", { enum: ["running", "completed", "stopped", "failed"] }).notNull().default("running"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("chat_turns_chat_id").on(table.chatId)],
)
