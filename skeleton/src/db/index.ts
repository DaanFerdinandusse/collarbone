// Server only (it reads the filesystem and the database): Drizzle schema, the driver switch
// (PGlite or Postgres) and the document store. Never import it from client components.

export * from "./schema"
export { getDb, connectPostgres, createPgliteDb, pgliteDataDir } from "./client"
export type { DB, DbTx, PgliteDb, Schema } from "./client"
export { migratePglite } from "./migrate"
export type { EmbeddedMigration } from "./migrate"
export { createDocStore, DocNotFoundError } from "./store"
export type { DocStore, DocSummary, SubmitOptions } from "./store"
export { createChatStore, isOrphanLock, upsertMessage, ORPHAN_LOCK_MS } from "./chat-store"
export type { ChatRow, ChatStore, ChatTurnRow, ReleaseOptions, StoredFile, TakeLockResult, TurnStatus } from "./chat-store"
export { assertTurnActive, turnGuard, TurnSupersededError } from "./turn-guard"
export type { TurnRef } from "./turn-guard"
