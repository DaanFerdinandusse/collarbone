// Lazy healing of a chat's turn lock runs on every snapshot read and prompt. Every write is
// conditional on the stale turn id or pending run id, so a live turn keeps its lock.

import type { UIMessage } from "ai"
import { getRun } from "workflow/api"

import { isOrphanLock, type ChatRow, type ChatStore } from "../db/chat-store"
import { finalizeTurnMessage, hasContent } from "./messages"
import { assistantMessageIdFor } from "./stream"
import { readTurnMessage } from "./turn-stream"
import { readRunState, type RunState } from "./turn-state"

/** Stream retention is one day on Hobby; a pending save older than this cannot be rebuilt. */
export const PENDING_SAVE_TTL_MS = 23 * 60 * 60_000
/** A stop that has not ended the run after this long is cancelled again by the next read. */
export const STOP_STALE_MS = 45_000

export const START_FAILED = "The reply could not start. Send it again."
const FAILED_REPLY = "The last reply did not finish. Send it again to retry."
const STOP_REASON = "Stopped by the person"

export function runState(runId: string): Promise<RunState> {
  return readRunState(() => getRun(runId).status)
}

export function cancelRun(runId: string): Promise<void> {
  return getRun(runId).cancel({ cancelReason: STOP_REASON })
}

/**
 * The lock: released when start() failed or never recorded a run (after ORPHAN_LOCK_MS);
 * reconciled and released when the run is confirmed over or missing; left alone when its status
 * cannot be read; cancelled again when a stop is stale. A pending save is rebuilt from the stream.
 */
export async function healChat(chats: ChatStore, row: ChatRow): Promise<ChatRow> {
  let current = row
  if (current.activeTurnId) current = await healLock(chats, current)
  if (current.pendingRunId) current = await healPending(chats, current)
  return current
}

async function healLock(chats: ChatStore, row: ChatRow): Promise<ChatRow> {
  const turnId = row.activeTurnId
  if (!turnId) return row
  const runId = row.activeRunId
  if (!runId) {
    const startFailed = (await chats.getTurn(turnId))?.status === "failed"
    if (!startFailed && !isOrphanLock(row)) return row
    await chats.releaseTurn(row.id, turnId, { status: "failed", lastError: START_FAILED })
    return (await chats.getChat(row.id)) ?? row
  }
  const state = await runState(runId)
  if (state.kind === "unknown") return row
  if (state.kind === "live") {
    if (row.stopRequestedAt && Date.now() - row.stopRequestedAt.getTime() > STOP_STALE_MS) {
      await cancelRun(runId).catch((error: unknown) => console.error(`[chat ${row.id}] cancel retry failed`, error))
    }
    return row
  }
  await reconcileEndedTurn(chats, row, turnId, runId, state)
  return (await chats.getChat(row.id)) ?? row
}

/**
 * Finishes a turn whose run is confirmed over or missing: saves the reply from the stream if the
 * workflow did not, then releases the lock. A reply that could not be read is recorded as a pending
 * save in the same transaction that releases the lock, so it is never lost.
 */
export async function reconcileEndedTurn(
  chats: ChatStore,
  row: ChatRow,
  turnId: string,
  runId: string,
  state: Extract<RunState, { kind: "terminal" } | { kind: "missing" }>,
): Promise<boolean> {
  const failed = state.kind === "missing" || state.status === "failed"
  const stopped = state.kind === "terminal" && (state.status === "cancelled" || row.stopRequestedAt !== null)
  const alreadySaved = row.messages.some((m) => m.id === assistantMessageIdFor(turnId))
  const saved = alreadySaved || state.kind === "missing" ? "saved" : await saveFromStream(chats, row.id, turnId, runId, stopped)
  return chats.releaseTurn(row.id, turnId, {
    status: failed ? "failed" : "idle",
    lastError: failed ? FAILED_REPLY : undefined,
    outcome: failed ? "failed" : stopped ? "stopped" : "completed",
    ...(saved === "error" ? { pendingRunId: runId } : {}),
  })
}

async function healPending(chats: ChatStore, row: ChatRow): Promise<ChatRow> {
  const runId = row.pendingRunId
  const turnId = row.pendingTurnId
  if (!runId) return row
  const done = async () => {
    await chats.clearPendingSave(row.id, runId)
    return (await chats.getChat(row.id)) ?? row
  }
  if (!turnId || row.messages.some((m) => m.id === assistantMessageIdFor(turnId))) return done()
  if (row.pendingSince && Date.now() - row.pendingSince.getTime() > PENDING_SAVE_TTL_MS) return done()
  const state = await runState(runId)
  if (state.kind === "unknown" || state.kind === "live") return row
  if (state.kind === "missing") return done()
  const stopped = (await chats.getTurn(turnId))?.status === "stopped"
  const read = await readStreamedMessage(runId, turnId, stopped)
  if (read.kind === "error") return row
  if (read.kind === "empty") return done()
  await chats.savePendingMessage(row.id, runId, read.message)
  return (await chats.getChat(row.id)) ?? row
}

type StreamedMessage = { kind: "message"; message: UIMessage } | { kind: "empty" } | { kind: "error" }

async function readStreamedMessage(runId: string, turnId: string, stopped: boolean): Promise<StreamedMessage> {
  try {
    // A cancelled run may never close its stream; stop reading when it goes quiet.
    const streamed = await readTurnMessage({ runId, turnId, idleMs: 2_000 })
    if (!streamed) return { kind: "empty" }
    const message = finalizeTurnMessage(streamed, {
      turnId,
      kind: "turn",
      createdAt: new Date().toISOString(),
      ...(stopped ? { stopped: true } : {}),
    })
    return hasContent(message) ? { kind: "message", message } : { kind: "empty" }
  } catch (error) {
    console.error(`[chat] could not read turn ${turnId} from run ${runId}`, error)
    return { kind: "error" }
  }
}

async function saveFromStream(
  chats: ChatStore,
  chatId: string,
  turnId: string,
  runId: string,
  stopped: boolean,
): Promise<"saved" | "empty" | "error"> {
  const read = await readStreamedMessage(runId, turnId, stopped)
  if (read.kind !== "message") return read.kind
  try {
    await chats.saveTurnMessage(chatId, turnId, read.message)
    return "saved"
  } catch (error) {
    console.error(`[chat ${chatId}] could not save turn ${turnId}`, error)
    return "error"
  }
}
