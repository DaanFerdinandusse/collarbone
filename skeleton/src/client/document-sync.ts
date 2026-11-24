// The document session's engine, without React: the proven reconcile functions of doc/client-sync.ts
// plus the timing and the network around them (docs/architecture.md section 7).
//
//   in    log entries from the chat stream (data-doc-op), from POST results and from catch-up reads;
//         a gap in seq is filled by reading the log since the last applied entry;
//   out   the person's edits, debounced (400 ms) and flushed on demand (blur, hidden tab, unload, before
//         a turn); a submission that fails on the network stays in flight and is sent again with the
//         same opId, so the server applies it once.

import { diffDocs } from "../doc/diff"
import { createClientSync, dirtyIds, editLocal, inFlightSubmissions, missingSince, receive, sentView, takeFlush, type ClientSync } from "../doc/client-sync"
import { newOpId } from "../doc/ids"
import type { Applied, BlockContent, BlockId, DataValidator, Doc, Submission, SubmitResult } from "../doc/types"
import type { SaveState } from "./types"

/** A POST that failed. `retry` is false when sending the same submission again cannot help (a 4xx). */
export class SubmitError extends Error {
  override name = "SubmitError"
  constructor(
    message: string,
    readonly retry: boolean,
  ) {
    super(message)
  }
}

export interface DocumentSyncIO {
  submit(submission: Submission, options: { keepalive: boolean }): Promise<SubmitResult>
  opsSince(seq: number): Promise<Applied[]>
}

export interface DocumentSyncOptions {
  debounceMs?: number
  /** Delays between automatic resends of failed submissions. */
  retryMs?: readonly number[]
  isOnline?: () => boolean
}

export interface DocumentSyncSnapshot {
  readonly sync: ClientSync
  readonly doc: Doc
  readonly dirty: ReadonlySet<BlockId>
  readonly saveState: SaveState
  /** Every opId received so far (stream, POST results, catch-up), to tell which tool calls have landed. */
  readonly opIds: ReadonlySet<string>
}

export interface DocumentSync {
  getSnapshot(): DocumentSyncSnapshot
  subscribe(listener: () => void): () => void
  editLocal(blocks: readonly BlockContent[]): void
  receive(entries: readonly Applied[]): void
  flush(options?: { keepalive?: boolean }): Promise<void>
  /** Sends the in-flight submissions again (the network is back). */
  retry(): void
  /** Reads the log since the last applied entry (a turn ended, the tab is visible again, ...). */
  catchUp(): Promise<void>
  dispose(): void
}

const DEFAULT_RETRY_MS = [1_000, 3_000, 8_000, 15_000]
/** After this many flushes in a row with rejected ops, wait for the person's next edit. */
const MAX_REJECTED_STREAK = 3

export function createDocumentSync(initial: Doc, registry: DataValidator, io: DocumentSyncIO, options: DocumentSyncOptions = {}): DocumentSync {
  const debounceMs = options.debounceMs ?? 400
  const retryMs = options.retryMs ?? DEFAULT_RETRY_MS
  const isOnline = options.isOnline ?? (() => typeof navigator === "undefined" || navigator.onLine)

  let state = createClientSync(initial)
  let failure: "offline" | "error" | null = null
  let rejectedStreak = 0
  let retryAttempt = 0
  let fetching: Promise<void> | null = null
  let debounce: ReturnType<typeof setTimeout> | undefined
  /** A debounced flush is waiting: a log entry must not push it further away. */
  let scheduled = false
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  const opIds = new Set<string>()
  const listeners = new Set<() => void>()

  const makeSnapshot = (): DocumentSyncSnapshot => {
    const dirty = dirtyIds(state)
    const pending = dirty.size > 0 || state.inFlight.length > 0
    const saveState: SaveState = !pending ? "saved" : failure === "offline" ? "offline" : failure === "error" ? "error" : "saving"
    return { sync: state, doc: { ...state.base, blocks: [...state.local] }, dirty, saveState, opIds: new Set(opIds) }
  }
  let snapshot = makeSnapshot()

  const publish = () => {
    snapshot = makeSnapshot()
    for (const listener of listeners) listener()
  }

  const schedule = (ms: number) => {
    clearTimeout(debounce)
    scheduled = true
    debounce = setTimeout(() => void flush(), ms)
  }

  /**
   * A log entry can leave intent that no edit will ever send: the person typed into a block the
   * agent removed, the client put it back, and the server (its anchor gone too) placed it at the
   * end. What remains is a move back to where the person sees it. Without this it would wait for
   * the next keystroke, and a reload before that would show the block somewhere else.
   */
  const sendLeftover = () => {
    if (!scheduled && diffDocs(sentView(state), state.local).length > 0) schedule(debounceMs)
  }

  const scheduleRetry = () => {
    clearTimeout(retryTimer)
    const delay = retryMs[Math.min(retryAttempt, retryMs.length - 1)]
    retryAttempt += 1
    retryTimer = setTimeout(retry, delay)
  }

  function take(entries: readonly Applied[]): void {
    for (const entry of entries) opIds.add(entry.opId)
    state = receive(state, entries)
    publish()
    if (missingSince(state) !== null) void catchUp()
    else sendLeftover()
  }

  async function send(submission: Submission, keepalive: boolean): Promise<void> {
    try {
      const result = await io.submit(submission, { keepalive })
      failure = null
      retryAttempt = 0
      rejectedStreak = result.rejected.length > 0 ? rejectedStreak + 1 : 0
      take([result.applied])
      // A rejected op (the agent removed the block the person was editing) leaves the edit dirty;
      // the next flush sends it in the form the server now accepts (client-sync rebased it).
      if (result.rejected.length > 0) {
        failure = rejectedStreak >= MAX_REJECTED_STREAK ? "error" : null
        if (rejectedStreak < MAX_REJECTED_STREAK) schedule(debounceMs)
        publish()
      }
    } catch (error) {
      if (error instanceof SubmitError && !error.retry) {
        // Sending it again cannot help: drop it from flight; the edit stays local and dirty.
        state = { ...state, inFlight: state.inFlight.filter((flight) => flight.opId !== submission.opId) }
        failure = "error"
      } else {
        failure = isOnline() ? "error" : "offline"
        if (isOnline()) scheduleRetry()
      }
      publish()
    }
  }

  async function flush({ keepalive = false }: { keepalive?: boolean } = {}): Promise<void> {
    clearTimeout(debounce)
    scheduled = false
    const sends: Promise<void>[] = []
    for (;;) {
      const taken = takeFlush(state, newOpId(), registry)
      if (!taken.submission) break
      state = taken.state
      sends.push(send(taken.submission, keepalive))
    }
    if (sends.length > 0) publish()
    await Promise.all(sends)
  }

  function retry(): void {
    clearTimeout(retryTimer)
    for (const submission of inFlightSubmissions(state)) void send(submission, false)
  }

  function catchUp(): Promise<void> {
    fetching ??= (async () => {
      try {
        for (let round = 0; round < 5; round++) {
          const entries = await io.opsSince(state.base.seq)
          if (entries.length === 0) break
          for (const entry of entries) opIds.add(entry.opId)
          state = receive(state, entries)
          publish()
          if (missingSince(state) === null) {
            sendLeftover()
            break
          }
        }
      } catch {
        // Offline or the server is away: the next catch-up (online, visible, turn end) tries again.
      } finally {
        fetching = null
      }
    })()
    return fetching
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    editLocal(blocks) {
      const next = editLocal(state, blocks)
      // editLocal keeps the block objects that did not change: nothing to report when all are kept.
      if (next.local.length === state.local.length && next.local.every((block, i) => block === state.local[i])) return
      state = next
      rejectedStreak = 0
      publish()
      schedule(debounceMs)
    },
    receive: take,
    flush,
    retry,
    catchUp,
    dispose() {
      clearTimeout(debounce)
      clearTimeout(retryTimer)
    },
  }
}
