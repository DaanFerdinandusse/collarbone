// Writes to a chat row and its turn records use transactions. The rules:
//
// - The turn lock is `chats.active_turn_id`. Taking it also appends the user message and records
//   the turn, in one transaction, so a chat is never locked without the message that locked it.
// - Every write a turn makes (save its reply, release) is conditional on `active_turn_id = turnId`,
//   so a cancelled or superseded run can never touch a newer turn. A write that matches nothing
//   returns false.
// - Messages are upserted by id, so a retried step never duplicates one.

import type { UIMessage } from "ai"
import { and, eq, isNull } from "drizzle-orm"
import { nanoid } from "nanoid"

import type { DB, DbTx } from "./client"
import { chats, chatTurns, files } from "./schema"

export type ChatRow = typeof chats.$inferSelect
export type ChatTurnRow = typeof chatTurns.$inferSelect
export type TurnStatus = ChatTurnRow["status"]

/** A lock with no run id older than this is a crash between taking the lock and start(). */
export const ORPHAN_LOCK_MS = 60_000

export type TakeLockResult =
  | { kind: "locked" }
  /** Another turn holds the lock. */
  | { kind: "busy"; activeTurnId: string }
  /** This turn id was recorded before (a double submit or a retried request). */
  | { kind: "known"; turn: ChatTurnRow }
  | { kind: "missing" }

export interface ReleaseOptions {
  status: "idle" | "failed"
  lastError?: string
  /** The turn record's final status; by default stopped when a stop was requested, else completed. */
  outcome?: Exclude<TurnStatus, "running">
  /** Records a pending save for this run in the same transaction (the reply could not be saved). */
  pendingRunId?: string
}

export interface StoredFile {
  id: string
  chatId: string
  name: string
  mediaType: string
  bytes: Uint8Array
}

export interface ChatStore {
  createChat(input: { docId: string; id?: string }): Promise<ChatRow>
  getChat(chatId: string): Promise<ChatRow | null>
  getChatByDoc(docId: string): Promise<ChatRow | null>
  getTurn(turnId: string): Promise<ChatTurnRow | null>
  takeTurnLock(chatId: string, turnId: string, message: UIMessage): Promise<TakeLockResult>
  setActiveRun(chatId: string, turnId: string, runId: string): Promise<boolean>
  /** Upserts the message by id while `turnId` holds the lock. */
  saveTurnMessage(chatId: string, turnId: string, message: UIMessage): Promise<boolean>
  markPendingSave(chatId: string, turnId: string, runId: string): Promise<boolean>
  /** Saves a rebuilt reply after its turn's user message and clears the pending record for `runId`. */
  savePendingMessage(chatId: string, runId: string, message: UIMessage): Promise<boolean>
  clearPendingSave(chatId: string, runId: string): Promise<boolean>
  releaseTurn(chatId: string, turnId: string, options: ReleaseOptions): Promise<boolean>
  markTurnFailed(chatId: string, turnId: string, error: string): Promise<void>
  /** Marks a stop on the running turn; null when the chat is idle. */
  requestStop(chatId: string): Promise<{ turnId: string; runId: string | null } | null>
  addFile(input: Omit<StoredFile, "id">): Promise<StoredFile>
  getFile(fileId: string): Promise<StoredFile | null>
}

export function isOrphanLock(row: ChatRow, now = Date.now()): boolean {
  return row.activeTurnId !== null && row.activeRunId === null && now - row.updatedAt.getTime() > ORPHAN_LOCK_MS
}

/** Replaces the message with the same id in place, or appends it. */
export function upsertMessage(messages: readonly UIMessage[], message: UIMessage): UIMessage[] {
  const index = messages.findIndex((m) => m.id === message.id)
  if (index < 0) return [...messages, message]
  return messages.map((m, i) => (i === index ? message : m))
}

function turnIdOf(message: UIMessage): string | undefined {
  const metadata = message.metadata as { turnId?: unknown } | undefined
  return typeof metadata?.turnId === "string" ? metadata.turnId : undefined
}

/** Puts a late reply right after the user message of its turn (a later turn may have started). */
function insertAfterTurn(messages: readonly UIMessage[], message: UIMessage): UIMessage[] {
  if (messages.some((m) => m.id === message.id)) return upsertMessage(messages, message)
  const turnId = turnIdOf(message)
  const at = messages.findLastIndex((m) => m.role === "user" && turnIdOf(m) === turnId)
  if (at < 0) return [...messages, message]
  return [...messages.slice(0, at + 1), message, ...messages.slice(at + 1)]
}

export function createChatStore({ db }: { db: DB }): ChatStore {
  const lockedChat = async (tx: DbTx, chatId: string) => {
    const [row] = await tx.select().from(chats).where(eq(chats.id, chatId)).for("update")
    return row ?? null
  }

  return {
    async createChat({ docId, id }) {
      const [row] = await db
        .insert(chats)
        .values({ id: id ?? nanoid(), docId })
        .returning()
      return row
    },

    async getChat(chatId) {
      const [row] = await db.select().from(chats).where(eq(chats.id, chatId)).limit(1)
      return row ?? null
    },

    async getChatByDoc(docId) {
      const [row] = await db.select().from(chats).where(eq(chats.docId, docId)).limit(1)
      return row ?? null
    },

    async getTurn(turnId) {
      const [row] = await db.select().from(chatTurns).where(eq(chatTurns.turnId, turnId)).limit(1)
      return row ?? null
    },

    takeTurnLock(chatId, turnId, message) {
      return db.transaction(async (tx): Promise<TakeLockResult> => {
        const chat = await lockedChat(tx, chatId)
        if (!chat) return { kind: "missing" }
        const [known] = await tx.select().from(chatTurns).where(eq(chatTurns.turnId, turnId)).limit(1)
        if (known) return { kind: "known", turn: known }
        if (chat.activeTurnId) return { kind: "busy", activeTurnId: chat.activeTurnId }
        await tx
          .update(chats)
          .set({
            status: "running",
            activeTurnId: turnId,
            activeRunId: null,
            stopRequestedAt: null,
            lastError: null,
            messages: upsertMessage(chat.messages, message),
            updatedAt: new Date(),
          })
          .where(eq(chats.id, chatId))
        await tx.insert(chatTurns).values({ turnId, chatId, status: "running" })
        return { kind: "locked" }
      })
    },

    setActiveRun(chatId, turnId, runId) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .update(chats)
          .set({ activeRunId: runId, updatedAt: new Date() })
          .where(and(eq(chats.id, chatId), eq(chats.activeTurnId, turnId)))
          .returning({ id: chats.id })
        if (rows.length === 0) return false
        await tx.update(chatTurns).set({ runId }).where(eq(chatTurns.turnId, turnId))
        return true
      })
    },

    saveTurnMessage(chatId, turnId, message) {
      return db.transaction(async (tx) => {
        const chat = await lockedChat(tx, chatId)
        if (!chat || chat.activeTurnId !== turnId) return false
        await tx
          .update(chats)
          .set({ messages: upsertMessage(chat.messages, message), updatedAt: new Date() })
          .where(eq(chats.id, chatId))
        return true
      })
    },

    async markPendingSave(chatId, turnId, runId) {
      const rows = await db
        .update(chats)
        .set({ pendingRunId: runId, pendingTurnId: turnId, pendingSince: new Date(), updatedAt: new Date() })
        .where(and(eq(chats.id, chatId), eq(chats.activeTurnId, turnId)))
        .returning({ id: chats.id })
      return rows.length > 0
    },

    savePendingMessage(chatId, runId, message) {
      return db.transaction(async (tx) => {
        const chat = await lockedChat(tx, chatId)
        if (!chat || chat.pendingRunId !== runId) return false
        await tx
          .update(chats)
          .set({
            messages: insertAfterTurn(chat.messages, message),
            pendingRunId: null,
            pendingTurnId: null,
            pendingSince: null,
            updatedAt: new Date(),
          })
          .where(eq(chats.id, chatId))
        return true
      })
    },

    async clearPendingSave(chatId, runId) {
      const rows = await db
        .update(chats)
        .set({ pendingRunId: null, pendingTurnId: null, pendingSince: null, updatedAt: new Date() })
        .where(and(eq(chats.id, chatId), eq(chats.pendingRunId, runId)))
        .returning({ id: chats.id })
      return rows.length > 0
    },

    releaseTurn(chatId, turnId, { status, lastError, outcome, pendingRunId }) {
      return db.transaction(async (tx) => {
        const chat = await lockedChat(tx, chatId)
        if (!chat || chat.activeTurnId !== turnId) return false
        const finalStatus: TurnStatus =
          status === "failed" ? "failed" : (outcome ?? (chat.stopRequestedAt ? "stopped" : "completed"))
        await tx
          .update(chats)
          .set({
            status,
            lastError: lastError ?? null,
            activeTurnId: null,
            activeRunId: null,
            stopRequestedAt: null,
            ...(pendingRunId ? { pendingRunId, pendingTurnId: turnId, pendingSince: new Date() } : {}),
            updatedAt: new Date(),
          })
          .where(eq(chats.id, chatId))
        await tx
          .update(chatTurns)
          .set({ status: finalStatus, error: lastError ?? null, finishedAt: new Date() })
          .where(eq(chatTurns.turnId, turnId))
        return true
      })
    },

    async markTurnFailed(chatId, turnId, error) {
      await db
        .update(chatTurns)
        .set({ status: "failed", error, finishedAt: new Date() })
        .where(and(eq(chatTurns.turnId, turnId), eq(chatTurns.chatId, chatId), eq(chatTurns.status, "running")))
    },

    async requestStop(chatId) {
      return db.transaction(async (tx) => {
        const chat = await lockedChat(tx, chatId)
        if (!chat?.activeTurnId) return null
        await tx
          .update(chats)
          .set({ stopRequestedAt: chat.stopRequestedAt ?? new Date(), updatedAt: new Date() })
          .where(and(eq(chats.id, chatId), isNull(chats.stopRequestedAt)))
        return { turnId: chat.activeTurnId, runId: chat.activeRunId }
      })
    },

    async addFile(input) {
      const [row] = await db
        .insert(files)
        .values({ id: nanoid(), ...input })
        .returning()
      return { id: row.id, chatId: row.chatId, name: row.name, mediaType: row.mediaType, bytes: row.bytes }
    },

    async getFile(fileId) {
      const [row] = await db.select().from(files).where(eq(files.id, fileId)).limit(1)
      return row ? { id: row.id, chatId: row.chatId, name: row.name, mediaType: row.mediaType, bytes: row.bytes } : null
    },
  }
}
