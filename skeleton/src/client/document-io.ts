// The document session's network: POST /api/docs/[docId]/ops and GET /api/docs/[docId]?since=<seq>.

import type { Applied, Submission, SubmitResult } from "../doc/types"
import { SubmitError, type DocumentSyncIO } from "./document-sync"

/** Browsers refuse keepalive bodies above 64 KB; a larger flush on unload goes as an ordinary request. */
const KEEPALIVE_LIMIT = 60_000

export function documentIO(docId: string): DocumentSyncIO {
  const base = `/api/docs/${encodeURIComponent(docId)}`
  return {
    async submit(submission: Submission, { keepalive }): Promise<SubmitResult> {
      const body = JSON.stringify(submission)
      const response = await fetch(`${base}/ops`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: keepalive && body.length < KEEPALIVE_LIMIT,
      }).catch((error: unknown) => {
        throw new SubmitError(error instanceof Error ? error.message : "network error", true)
      })
      if (!response.ok) {
        throw new SubmitError(`save failed with ${response.status}`, response.status >= 500 || response.status === 408 || response.status === 429)
      }
      return (await response.json()) as SubmitResult
    },
    async opsSince(seq: number): Promise<Applied[]> {
      const response = await fetch(`${base}?since=${seq}`, { cache: "no-store" })
      if (!response.ok) throw new Error(`reading the document log failed with ${response.status}`)
      const body = (await response.json()) as { entries?: Applied[] }
      return body.entries ?? []
    },
  }
}
