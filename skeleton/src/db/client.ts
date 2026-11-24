// The runtime driver switch: DATABASE_URL set -> Neon (WebSocket Pool, real transactions);
// unset -> PGlite in .collarbone/pg under the app's working directory (or COLLARBONE_PGLITE_DIR, which
// the end-to-end tests point at a fresh folder), migrated at first use.
// One instance per process, kept on globalThis so dev reloads do not open the data folder twice.

import type { PGlite } from "@electric-sql/pglite"
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core"
import type { ExtractTablesWithRelations } from "drizzle-orm"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"

import { migratePglite } from "./migrate"
import * as schema from "./schema"

export type Schema = typeof schema
/** The common type of both drivers. Use only what both support (no db.batch). */
export type DB = PgDatabase<PgQueryResultHKT, Schema>
export type DbTx = PgTransaction<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>
export type PgliteDb = DB & { $client: PGlite }

const INSTANCE = Symbol.for("collarbone.db")
type Holder = { [INSTANCE]?: Promise<DB> }

/** The data folder PGlite uses when DATABASE_URL is unset. */
export function pgliteDataDir(cwd: string = process.cwd()): string {
  return join(cwd, ".collarbone", "pg")
}

export function getDb(): Promise<DB> {
  const holder = globalThis as Holder
  holder[INSTANCE] ??= connect().catch((error: unknown) => {
    delete holder[INSTANCE]
    throw error
  })
  return holder[INSTANCE]
}

async function connect(): Promise<DB> {
  const url = process.env.DATABASE_URL
  return url ? connectPostgres(url) : createPgliteDb(process.env.COLLARBONE_PGLITE_DIR || pgliteDataDir())
}

export async function connectPostgres(connectionString: string): Promise<DB> {
  const { Pool } = await import("@neondatabase/serverless")
  const { drizzle } = await import("drizzle-orm/neon-serverless")
  return drizzle({ client: new Pool({ connectionString }), schema })
}

/** A migrated PGlite database: in memory without a folder (tests), or persisted in `dataDir`. */
export async function createPgliteDb(dataDir?: string): Promise<PgliteDb> {
  const { PGlite } = await import("@electric-sql/pglite")
  const { drizzle } = await import("drizzle-orm/pglite")
  if (dataDir) await mkdir(dataDir, { recursive: true })
  const client = dataDir ? new PGlite(dataDir) : new PGlite()
  await client.waitReady
  await migratePglite(client)
  return drizzle({ client, schema })
}
