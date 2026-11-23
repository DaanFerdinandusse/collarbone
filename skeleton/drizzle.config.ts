import { defineConfig } from "drizzle-kit"

// `pnpm db:generate` writes SQL migrations here and embeds them (scripts/embed-migrations.ts) so
// PGlite can apply them at first use. On Postgres (Neon) apply them with `pnpm db:migrate`,
// using the unpooled connection string.
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations/sql",
  ...(url ? { dbCredentials: { url } } : {}),
})
