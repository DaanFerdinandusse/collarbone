import { randomBytes } from "node:crypto"

import { beforeEach, describe, expect, it, vi } from "vitest"

import { createPgliteDb, type DB } from "../../db/client"
import type { ImportedCodexAuth } from "./auth-json"
import type { RefreshedTokens } from "./refresh"
import { CodexNotConnectedError, createCodexTokenStore } from "./token-store"

// The credential row on a real (in-memory) Postgres: where the credential comes from, when it is
// refreshed, and that two server instances rotate the refresh token once between them.

const MINUTE = 60_000
const env = { CODEX_TOKEN_KEY: randomBytes(32).toString("base64") }

function auth(name: string, expiresInMs: number): ImportedCodexAuth {
  return { accessToken: `access-${name}`, refreshToken: `refresh-${name}`, accountId: "acct", expiresAt: new Date(Date.now() + expiresInMs) }
}

function rotated(name: string): RefreshedTokens {
  return { accessToken: `access-${name}`, refreshToken: `refresh-${name}`, accountId: "acct", expiresAt: new Date(Date.now() + 60 * MINUTE) }
}

let db: DB
beforeEach(async () => {
  db = await createPgliteDb()
})

const never = async (): Promise<RefreshedTokens> => {
  throw new Error("refresh must not run")
}

describe("codex token store", () => {
  it("is not connected without a row or a sign-in source", async () => {
    const store = createCodexTokenStore({ db, env, refresh: never, readSource: async () => undefined })
    await expect(store.getCredential()).rejects.toBeInstanceOf(CodexNotConnectedError)
    expect(await store.describe()).toEqual({ connected: false })
  })

  it("takes the credential from the sign-in source and stores it encrypted", async () => {
    const store = createCodexTokenStore({ db, env, refresh: never, readSource: async () => auth("a", 60 * MINUTE) })
    expect((await store.getCredential()).accessToken).toBe("access-a")
    const rows = await db.query.codexCredentials.findMany()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.accessTokenEnc).not.toContain("access-a")
    expect(rows[0]?.refreshTokenEnc).not.toContain("refresh-a")
    // A second instance without the source reads the row.
    const other = createCodexTokenStore({ db, env, refresh: never, readSource: async () => undefined })
    expect((await other.getCredential()).accessToken).toBe("access-a")
  })

  it("lets the newer of the row and the source win", async () => {
    await createCodexTokenStore({ db, env, refresh: never, readSource: async () => auth("a", 60 * MINUTE) }).getCredential()
    const older = createCodexTokenStore({ db, env, refresh: never, readSource: async () => auth("stale", 30 * MINUTE) })
    expect((await older.getCredential()).accessToken).toBe("access-a")
    const newer = createCodexTokenStore({ db, env, refresh: never, readSource: async () => auth("b", 120 * MINUTE) })
    expect((await newer.getCredential()).accessToken).toBe("access-b")
  })

  it("refreshes a token that expires within five minutes, once, and keeps the rotated tokens", async () => {
    const refresh = vi.fn(async (refreshToken: string) => {
      expect(refreshToken).toBe("refresh-a")
      return rotated("b")
    })
    const source = async () => auth("a", 2 * MINUTE)
    const store = createCodexTokenStore({ db, env, refresh, readSource: source })
    expect((await store.getCredential()).accessToken).toBe("access-b")
    expect((await store.getCredential()).accessToken).toBe("access-b")
    // The stale source must not bring the old token back in another instance.
    const other = createCodexTokenStore({ db, env, refresh, readSource: source })
    expect((await other.getCredential()).accessToken).toBe("access-b")
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it("refreshes a token the endpoint rejected, unless it was already replaced", async () => {
    const refresh = vi.fn(async () => rotated("b"))
    // The sign-in file still holds the rejected token; the rotated one outlives it.
    const file = auth("a", 30 * MINUTE)
    const store = createCodexTokenStore({ db, env, refresh, readSource: async () => file })
    const first = await store.getCredential()
    expect((await store.getCredential({ rejectedAccessToken: first.accessToken })).accessToken).toBe("access-b")
    expect((await store.getCredential({ rejectedAccessToken: first.accessToken })).accessToken).toBe("access-b")
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it("rotates once when two instances need a refresh at the same time", async () => {
    await createCodexTokenStore({ db, env, refresh: never, readSource: async () => auth("a", 2 * MINUTE) }).save(auth("a", 2 * MINUTE))
    let calls = 0
    const refresh = async () => {
      calls += 1
      await new Promise((resolve) => setTimeout(resolve, 50))
      return rotated(`b${calls}`)
    }
    const one = createCodexTokenStore({ db, env, refresh, readSource: async () => undefined })
    const two = createCodexTokenStore({ db, env, refresh, readSource: async () => undefined })
    const [a, b] = await Promise.all([one.getCredential(), two.getCredential()])
    expect(calls).toBe(1)
    expect(a.accessToken).toBe("access-b1")
    expect(b.accessToken).toBe("access-b1")
  })

  it("replaces a row written with another key from the source, and says so without one", async () => {
    await createCodexTokenStore({ db, env, refresh: never, readSource: async () => auth("a", 60 * MINUTE) }).getCredential()
    const otherKey = { CODEX_TOKEN_KEY: randomBytes(32).toString("base64") }
    const lost = createCodexTokenStore({ db, env: otherKey, refresh: never, readSource: async () => undefined })
    await expect(lost.getCredential()).rejects.toThrow(/CODEX_TOKEN_KEY/)
    const again = createCodexTokenStore({ db, env: otherKey, refresh: never, readSource: async () => auth("a", 60 * MINUTE) })
    expect((await again.getCredential()).accessToken).toBe("access-a")
  })
})
