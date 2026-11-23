import type { PGlite } from "@electric-sql/pglite"

import { migrations as embedded } from "./migrations"

export interface EmbeddedMigration {
  tag: string
  hash: string
  statements: readonly string[]
}

/**
 * Applies the embedded migrations to a PGlite database, each in its own transaction, once.
 * Postgres (Neon) is migrated with `pnpm db:migrate` (drizzle-kit) instead.
 */
export async function migratePglite(client: PGlite, migrations: readonly EmbeddedMigration[] = embedded): Promise<void> {
  await client.exec(
    "create table if not exists collarbone_migrations (tag text primary key, hash text not null, applied_at timestamptz not null default now())",
  )
  const { rows } = await client.query<{ tag: string; hash: string }>("select tag, hash from collarbone_migrations")
  const done = new Map(rows.map((row) => [row.tag, row.hash]))
  for (const migration of migrations) {
    const appliedHash = done.get(migration.tag)
    // An applied migration that was edited afterwards would leave this database behind the schema.
    if (appliedHash !== undefined && appliedHash !== migration.hash) {
      throw new Error(
        `Migration ${migration.tag} changed after it was applied to this PGlite database. ` +
          "Add a new migration with `pnpm db:generate` instead, or delete the .collarbone/pg folder.",
      )
    }
    if (appliedHash !== undefined) continue
    await client.transaction(async (tx) => {
      for (const statement of migration.statements) await tx.exec(statement)
      await tx.query("insert into collarbone_migrations (tag, hash) values ($1, $2)", [migration.tag, migration.hash])
    })
  }
}
