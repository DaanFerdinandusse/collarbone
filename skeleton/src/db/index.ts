// Server only (it reads the filesystem and the database): Drizzle schema, the driver switch
// (PGlite or Postgres) and the document store. Never import it from client components.

export * from "./schema"
export { getDb, connectPostgres, createPgliteDb, pgliteDataDir } from "./client"
export type { DB, DbTx, PgliteDb, Schema } from "./client"
export { migratePglite } from "./migrate"
export type { EmbeddedMigration } from "./migrate"
export { createDocStore, DocNotFoundError } from "./store"
export type { DocStore, DocSummary, SubmitOptions } from "./store"
