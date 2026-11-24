// The turn guard (durable-agent-stream Property 4): a tool step's write lands only while its turn
// holds the chat's lock and no stop was requested. It runs inside the write's own transaction (as
// the `guard` of DocStore.submitOps), never as a check before the write.

import { eq } from "drizzle-orm"
import { FatalError } from "workflow"

import type { DbTx } from "./client"
import { chats } from "./schema"

/** The ids a turn's steps carry. Plain data, so it crosses the workflow step boundary. */
export interface TurnRef {
  chatId: string
  docId: string
  turnId: string
}

/** The turn no longer holds the lock, or a stop was requested. Fatal: a retry would be refused too. */
export class TurnSupersededError extends FatalError {
  override name = "TurnSupersededError"
  constructor(readonly turnId: string, readonly reason: "superseded" | "stopped") {
    super(reason === "stopped" ? "The person stopped this reply." : "A newer turn replaced this one.")
  }
}

/** Locks the chat row for share and throws TurnSupersededError unless `turn` may still write. */
export async function assertTurnActive(tx: DbTx, turn: Pick<TurnRef, "chatId" | "turnId">): Promise<void> {
  const [row] = await tx
    .select({ activeTurnId: chats.activeTurnId, stopRequestedAt: chats.stopRequestedAt })
    .from(chats)
    .where(eq(chats.id, turn.chatId))
    .for("share")
  if (!row || row.activeTurnId !== turn.turnId) throw new TurnSupersededError(turn.turnId, "superseded")
  if (row.stopRequestedAt) throw new TurnSupersededError(turn.turnId, "stopped")
}

/** The `guard` option for DocStore.submitOps. */
export function turnGuard(turn: Pick<TurnRef, "chatId" | "turnId">): (tx: DbTx) => Promise<void> {
  return (tx) => assertTurnActive(tx, turn)
}
