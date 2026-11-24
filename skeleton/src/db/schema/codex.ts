import { pgTable, text, timestamp } from "drizzle-orm/pg-core"

/**
 * The app's ChatGPT subscription tokens (AGENT_PROVIDER=codex). One row, "default". Both tokens are
 * encrypted with CODEX_TOKEN_KEY (AES-256-GCM); see skeleton/src/agent/codex/token-store.ts.
 */
export const codexCredentials = pgTable("codex_credentials", {
  id: text("id").primaryKey().default("default"),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  accountId: text("account_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastRefresh: timestamp("last_refresh", { withTimezone: true }),
  refreshLeaseUntil: timestamp("refresh_lease_until", { withTimezone: true }),
  // Random token of the caller holding the refresh lease. The token write and the release only
  // apply while this still matches.
  refreshLeaseOwner: text("refresh_lease_owner"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
})
