// The fetch the AI SDK's OpenAI provider calls instead of the global one. It turns a standard
// Responses request into a ChatGPT subscription request: headers from the stored OAuth credential,
// the body rewrite from wire.ts, the response.done rename, one refresh-and-retry on 401, and a typed
// error on a usage-limit 429. The headers follow the open-source pi agent's Codex client.

import { arch, platform, release } from "node:os"

import { parseUsageLimit } from "./errors"
import { codexTokenStore, type CodexCredential } from "./token-store"
import { collectResponseFromSse, createResponseDoneRename, rewriteCodexRequestBody } from "./wire"

const USER_AGENT = `pi (${platform()} ${release()}; ${arch()})`

type GetCredential = (options?: { rejectedAccessToken?: string }) => Promise<CodexCredential>

function buildHeaders(init: HeadersInit | undefined, credential: CodexCredential, sessionId: string | undefined): Headers {
  const headers = new Headers(init)
  headers.set("Authorization", `Bearer ${credential.accessToken}`)
  headers.set("chatgpt-account-id", credential.accountId)
  headers.set("originator", "pi")
  headers.set("User-Agent", USER_AGENT)
  headers.set("OpenAI-Beta", "responses=experimental")
  headers.set("accept", "text/event-stream")
  headers.set("content-type", "application/json")
  if (sessionId) {
    headers.set("session-id", sessionId)
    headers.set("x-client-request-id", sessionId)
  }
  return headers
}

function rewriteBody(body: BodyInit | null | undefined): { body?: string; sessionId?: string; wantsJson: boolean } {
  if (typeof body !== "string") return { wantsJson: false }
  const json: unknown = JSON.parse(body)
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { body, wantsJson: false }
  const rewritten = rewriteCodexRequestBody(json as Record<string, unknown>)
  return { body: JSON.stringify(rewritten.body), sessionId: rewritten.sessionId, wantsJson: rewritten.wantsJson }
}

export function createCodexFetch(getCredential: GetCredential, fetchImpl: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const { body, sessionId, wantsJson } = rewriteBody(init?.body)
    const send = (credential: CodexCredential) =>
      fetchImpl(input, { ...init, body: body ?? init?.body, headers: buildHeaders(init?.headers, credential, sessionId) })

    let credential = await getCredential()
    let response = await send(credential)

    if (response.status === 401) {
      // Refresh once with the rejected token as evidence, then retry once.
      await response.body?.cancel()
      credential = await getCredential({ rejectedAccessToken: credential.accessToken })
      response = await send(credential)
    }

    if (response.status === 429) {
      const text = await response.text()
      const usageLimit = parseUsageLimit(429, text)
      if (usageLimit) throw usageLimit
      return new Response(text, { status: 429, statusText: response.statusText, headers: response.headers })
    }

    if (!response.ok || !response.body) return response

    const headers = new Headers(response.headers)
    headers.delete("content-length")
    headers.delete("content-encoding")

    if (wantsJson) {
      const folded = collectResponseFromSse(await response.text())
      headers.set("content-type", "application/json")
      return new Response(JSON.stringify(folded), { status: 200, headers })
    }

    return new Response(response.body.pipeThrough(createResponseDoneRename()), {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }
}

/** The fetch on the app's stored credential. */
export const codexFetch: typeof fetch = createCodexFetch(async (options) => (await codexTokenStore()).getCredential(options))
