// The app's one ChatGPT subscription credential, in the codex_credentials row "default", encrypted
// with CODEX_TOKEN_KEY. On a serverless host many function instances read the row at once, so the
// refresh is single-flighted through a compare-and-set lease (lease.ts).
//
// Where the credential comes from: the Codex CLI's sign-in file. CODEX_AUTH_FILE names it (local
// development, usually ~/.codex/auth.json) or CODEX_AUTH_JSON carries its content (a host without
// that file). The newer of the row and that source wins, so signing in again with the CLI is picked
// up without a restart, and a token this app rotated is never replaced by an older copy.

import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

import { and, eq, isNull, lt, or, sql } from "drizzle-orm"

import { getDb, type DB } from "../../db/client"
import { codexCredentials } from "../../db/schema"
import { parseCodexAuthJson, type ImportedCodexAuth } from "./auth-json"
import { decryptToken, encryptToken, parseTokenKey } from "./crypto"
import { refreshUnderLease, REFRESH_TIMEOUT_MS, type LeaseStore } from "./lease"
import { refreshCodexTokens, type RefreshedTokens } from "./refresh"

const ROW_ID = "default"
// Refresh early, never at the last second. Not earlier than this: the Codex CLI on the same machine
// shares the refresh token and every refresh rotates it, so a needless refresh signs the CLI out.
const REFRESH_WINDOW_MS = 5 * 60_000
const LOSER_POLL_MS = 500
// The winner may take up to its refresh deadline; wait a little longer than that.
const LOSER_WAIT_MS = REFRESH_TIMEOUT_MS + 5_000
// Per-instance cache so a burst of model calls does not read the row each time.
const CACHE_MS = 60_000

export type CodexCredential = {
  accessToken: string
  accountId: string
  expiresAt: Date
  lastRefresh: Date | null
}

export type CodexCredentialSummary =
  | { connected: false }
  | { connected: true; accountId: string; expiresAt: Date; lastRefresh: Date | null }

export class CodexNotConnectedError extends Error {
  constructor(detail?: string) {
    super(
      `The ChatGPT subscription is not connected${detail ? ` (${detail})` : ""}. ` +
        "Sign in with the Codex CLI, then run `pnpm codex:connect`.",
    )
    this.name = "CodexNotConnectedError"
  }
}

type Env = Record<string, string | undefined>
type Row = typeof codexCredentials.$inferSelect

export interface CodexTokenStore {
  /**
   * The credential to call the endpoint with, refreshed when it expires within 5 minutes.
   * `rejectedAccessToken` is the 401 path: the endpoint refused that token, so refresh even if the
   * clock says it is fresh, unless another caller or the sign-in file already replaced it.
   * @throws CodexNotConnectedError when there is no row and no readable sign-in source.
   */
  getCredential(options?: { rejectedAccessToken?: string }): Promise<CodexCredential>
  /** Writes a credential, unless the row already holds a newer one (`force` writes it regardless). */
  save(auth: ImportedCodexAuth, options?: { force?: boolean }): Promise<void>
  /** No secrets, no refresh. */
  describe(): Promise<CodexCredentialSummary>
}

export interface CodexTokenStoreOptions {
  db: DB
  env?: Env
  refresh?: (refreshToken: string, options: { signal?: AbortSignal }) => Promise<RefreshedTokens>
  readSource?: (env: Env) => Promise<ImportedCodexAuth | undefined>
}

/** Reads the sign-in source named by the environment; undefined when none is set or readable. */
export async function readCodexAuthSource(env: Env = process.env): Promise<ImportedCodexAuth | undefined> {
  const inline = env.CODEX_AUTH_JSON?.trim()
  if (inline) return parseCodexAuthJson(inline)
  const file = env.CODEX_AUTH_FILE?.trim()
  if (!file) return undefined
  const path = file === "~" || file.startsWith("~/") ? join(homedir(), file.slice(1)) : file
  let raw: string
  try {
    raw = await readFile(path, "utf8")
  } catch {
    return undefined
  }
  return parseCodexAuthJson(raw)
}

export function createCodexTokenStore({
  db,
  env = process.env,
  refresh = refreshCodexTokens,
  readSource = readCodexAuthSource,
}: CodexTokenStoreOptions): CodexTokenStore {
  let cached: { credential: CodexCredential; readAt: number } | undefined

  const key = () => parseTokenKey(env.CODEX_TOKEN_KEY)

  const toCredential = (row: Row): CodexCredential => ({
    accessToken: decryptToken(row.accessTokenEnc, key()),
    accountId: row.accountId,
    expiresAt: row.expiresAt,
    lastRefresh: row.lastRefresh,
  })

  const needsRefresh = (expiresAt: Date, now = Date.now()) => expiresAt.getTime() - now < REFRESH_WINDOW_MS

  async function readRow(): Promise<Row | undefined> {
    const rows = await db.select().from(codexCredentials).where(eq(codexCredentials.id, ROW_ID)).limit(1)
    return rows[0]
  }

  async function save(auth: ImportedCodexAuth, { force = false }: { force?: boolean } = {}): Promise<void> {
    const k = key()
    const values = {
      id: ROW_ID,
      accessTokenEnc: encryptToken(auth.accessToken, k),
      refreshTokenEnc: encryptToken(auth.refreshToken, k),
      accountId: auth.accountId,
      expiresAt: auth.expiresAt,
      lastRefresh: auth.lastRefresh ?? null,
      refreshLeaseUntil: null,
      refreshLeaseOwner: null,
      updatedAt: new Date(),
    }
    await db
      .insert(codexCredentials)
      .values(values)
      .onConflictDoUpdate({
        target: codexCredentials.id,
        set: values,
        // A token rotated by a later refresh must never be replaced by an older copy.
        setWhere: force ? undefined : lt(codexCredentials.expiresAt, auth.expiresAt),
      })
    cached = undefined
  }

  /** The row, after taking over a newer credential from the sign-in source. */
  async function readCurrent(): Promise<Row> {
    let row = await readRow()
    let sourceError: unknown
    const source = await readSource(env).catch((error: unknown) => {
      sourceError = error
      return undefined
    })
    if (source && (!row || source.expiresAt.getTime() > row.expiresAt.getTime())) {
      await save(source)
      row = await readRow()
    }
    if (row && !readable(row)) {
      // CODEX_TOKEN_KEY changed since the row was written.
      if (!source) throw new CodexNotConnectedError("the stored credential cannot be read with this CODEX_TOKEN_KEY")
      await save(source, { force: true })
      row = await readRow()
    }
    if (!row) {
      throw new CodexNotConnectedError(sourceError instanceof Error ? "the sign-in file could not be read" : undefined)
    }
    return row
  }

  function readable(row: Row): boolean {
    try {
      decryptToken(row.accessTokenEnc, key())
      return true
    } catch {
      return false
    }
  }

  const owned = (owner: string) => and(eq(codexCredentials.id, ROW_ID), eq(codexCredentials.refreshLeaseOwner, owner))

  // The lease in SQL. take is one compare-and-set: exactly one caller across all instances wins
  // while the lease is live; a lease left by a crashed winner expires after LEASE_MS. commit and
  // release only apply while the caller's owner token is still on the row (lease.ts says why).
  const leaseStore: LeaseStore<Row> = {
    async take(owner, leaseMs) {
      const rows = await db
        .update(codexCredentials)
        .set({
          refreshLeaseUntil: sql`now() + make_interval(secs => ${leaseMs / 1000}::double precision)`,
          refreshLeaseOwner: owner,
        })
        .where(
          and(
            eq(codexCredentials.id, ROW_ID),
            or(isNull(codexCredentials.refreshLeaseUntil), lt(codexCredentials.refreshLeaseUntil, sql`now()`)),
          ),
        )
        .returning()
      return rows[0]
    },
    async commit(owner, next, refreshedAt) {
      const k = key()
      const rows = await db
        .update(codexCredentials)
        .set({
          accessTokenEnc: encryptToken(next.accessToken, k),
          refreshTokenEnc: encryptToken(next.refreshToken, k),
          accountId: next.accountId,
          expiresAt: next.expiresAt,
          lastRefresh: refreshedAt,
          refreshLeaseUntil: null,
          refreshLeaseOwner: null,
          updatedAt: refreshedAt,
        })
        .where(owned(owner))
        .returning({ id: codexCredentials.id })
      return rows.length > 0
    },
    async release(owner) {
      await db.update(codexCredentials).set({ refreshLeaseUntil: null, refreshLeaseOwner: null }).where(owned(owner))
    },
  }

  /** Waits for the lease winner to write a new token, then returns it. */
  async function waitForWinner(previous: Row): Promise<CodexCredential> {
    const deadline = Date.now() + LOSER_WAIT_MS
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, LOSER_POLL_MS))
      const row = await readRow()
      if (row && row.accessTokenEnc !== previous.accessTokenEnc) return toCredential(row)
      // The winner gave up (lease cleared without a new token): retry the race.
      if (row && row.refreshLeaseUntil === null) return refreshNow(row)
    }
    throw new Error("Timed out waiting for the subscription token refresh.")
  }

  async function refreshNow(row: Row): Promise<CodexCredential> {
    const result = await refreshUnderLease<Row>({
      store: leaseStore,
      owner: randomUUID(),
      // Someone refreshed between our read and the lease: their token is good.
      reuse: (leased) => leased.accessTokenEnc !== row.accessTokenEnc && !needsRefresh(leased.expiresAt),
      refresh: (leased, signal) => refresh(decryptToken(leased.refreshTokenEnc, key()), { signal }),
    })
    switch (result.kind) {
      case "lost":
        return waitForWinner(row)
      case "reused":
        return toCredential(result.row)
      case "refreshed": {
        if (!result.committed) {
          // The lease expired under us and another caller owns the row now; the rotated tokens are
          // good for this call but must not overwrite theirs.
          console.error("[codex] token refresh finished after the lease expired; not written")
        }
        const { tokens, refreshedAt } = result
        return {
          accessToken: tokens.accessToken,
          accountId: tokens.accountId,
          expiresAt: tokens.expiresAt,
          lastRefresh: refreshedAt,
        }
      }
    }
  }

  return {
    save,
    async getCredential({ rejectedAccessToken } = {}) {
      const now = Date.now()
      if (!rejectedAccessToken && cached && now - cached.readAt < CACHE_MS && !needsRefresh(cached.credential.expiresAt, now)) {
        return cached.credential
      }
      const row = await readCurrent()
      const current = toCredential(row)
      const rejected = rejectedAccessToken !== undefined && rejectedAccessToken === current.accessToken
      const credential = rejected || needsRefresh(current.expiresAt, now) ? await refreshNow(row) : current
      cached = { credential, readAt: Date.now() }
      return credential
    },
    async describe() {
      const row = await readRow()
      if (!row) return { connected: false }
      return { connected: true, accountId: row.accountId, expiresAt: row.expiresAt, lastRefresh: row.lastRefresh }
    },
  }
}

const SHARED = Symbol.for("collarbone.codex-token-store")
type Holder = { [SHARED]?: Promise<CodexTokenStore> }

/** The process-wide store on the app's database. */
export function codexTokenStore(): Promise<CodexTokenStore> {
  const holder = globalThis as Holder
  holder[SHARED] ??= getDb()
    .then((db) => createCodexTokenStore({ db }))
    .catch((error: unknown) => {
      delete holder[SHARED]
      throw error
    })
  return holder[SHARED]
}
