// Every "use step" function of a turn, and nothing else. The workflow bundle strips step bodies and
// the imports they use, so the database, the env and the app config never reach the workflow
// sandbox. Do not import `server-only` here: a bare side-effect import would survive the strip.
//
// Workflow retries steps, so each one is safe to run twice: tool writes carry a deterministic opId
// (the store answers a known opId with the stored result), message writes are upserts by id, and
// every turn write is conditional on the turn still holding the lock.

import type { JSONObject } from "@ai-sdk/provider"
import { asSchema, type ModelMessage } from "ai"
import type { z } from "zod"
import { FatalError, getWritable } from "workflow"

import { personChangedFields } from "../doc/ops"
import { changesSinceSeen, seeBlocks, seeDocument, seeResult, type SeenRevisions } from "../doc/seen"
import type { Doc } from "../doc/types"
import { WRITE_BLOCKS_ASKED } from "../blocks/limits"
import { turnGuard, type TurnRef } from "../db/turn-guard"
import {
  describeOutcome,
  opIdFor,
  planSubmission,
  readDocumentOutput,
  type DocToolOutput,
  type ReadDocumentOutput,
} from "./doc-tools"
import { finalizeTurnMessage, hasContent, toModelHistory } from "./messages"
import { agentModelRef, agentProviderOptions, modelProblemNow } from "./model"
import { buildSystemPrompt, changesNote } from "./prompt"
import { stores } from "./server-context"
import { assistantMessageIdFor, docOpPart, type ChatStreamPart } from "./stream"
import { DOC_TOOL_NAMES, type DocToolName, type DocToolSchemas } from "./tools"
import { readTurnMessage } from "./turn-stream"

export interface TurnInput {
  docId: string
  system: string
  messages: ModelMessage[]
  modelRef: string
  schemas: DocToolSchemas
  /** What the agent has seen at the start: the outline in the system prompt. */
  seen: SeenRevisions
  /** The document's seq when the turn began; the person's edits after it are protected for this turn. */
  startSeq: number
  providerOptions: Record<string, JSONObject>
}

export type TurnSkip = { skip: "superseded" | "stopped" }

async function writeParts(parts: ChatStreamPart[]): Promise<void> {
  const writer = getWritable<ChatStreamPart>().getWriter()
  try {
    for (const part of parts) await writer.write(part)
  } finally {
    writer.releaseLock()
  }
}

async function requireDoc(docId: string): Promise<Doc> {
  const doc = await (await stores()).docs.getDoc(docId)
  if (!doc) throw new FatalError("This chat's document no longer exists.")
  return doc
}

export async function loadTurnStep(chatId: string, turnId: string): Promise<TurnInput | TurnSkip> {
  "use step"
  const { app, chats } = await stores()
  const chat = await chats.getChat(chatId)
  if (!chat || chat.activeTurnId !== turnId) return { skip: "superseded" }
  // A stop that landed before the stop hook existed.
  if (chat.stopRequestedAt) return { skip: "stopped" }
  const problem = await modelProblemNow()
  if (problem) throw new FatalError(problem)
  const doc = await requireDoc(chat.docId)
  const history = chat.messages.filter((m) => m.id !== assistantMessageIdFor(turnId))
  const modelRef = agentModelRef()
  const schemas = {} as DocToolSchemas
  for (const name of DOC_TOOL_NAMES) {
    const schema: z.ZodType = app.registry.toolInputSchemas[name]
    schemas[name] = await asSchema(schema).jsonSchema
  }
  // The model is asked for fewer blocks per call than a call may hold (blocks/limits.ts).
  const written = schemas.write_blocks.properties?.blocks
  if (typeof written === "object") written.maxItems = WRITE_BLOCKS_ASKED
  return {
    docId: doc.id,
    system: buildSystemPrompt({ ...app.agent, catalog: app.registry.catalog, doc }),
    messages: await toModelHistory(history),
    modelRef,
    schemas,
    seen: seeDocument(doc),
    startSeq: doc.seq,
    providerOptions: agentProviderOptions(modelRef, { docId: doc.id, chatId }),
  }
}

export interface ToolStepResult {
  output: DocToolOutput | ReadDocumentOutput
  seen: SeenRevisions
}

/**
 * One document tool call. Submits under the turn guard (a stopped or superseded turn writes
 * nothing), then writes the log entry to the run's stream as a transient data-doc-op part. Every
 * submission is sent, also one whose ops were all rejected, so the client's seq stays dense.
 */
export async function documentToolStep(
  name: DocToolName,
  input: Record<string, unknown>,
  turn: TurnRef,
  toolCallId: string,
  seen: SeenRevisions,
  startSeq: number,
): Promise<ToolStepResult> {
  "use step"
  const { app, docs } = await stores()
  const registry = app.registry
  const doc = await requireDoc(turn.docId)
  if (name === "read_document") return { output: readDocumentOutput(doc, registry), seen: seeDocument(doc) }

  const opId = opIdFor(turn.turnId, toolCallId)
  // Only a change or a removal can undo the person's work; a write or a move cannot.
  const personChanges =
    name === "update_block" || name === "remove_block"
      ? personChangedFields(await docs.getOpsSince(turn.docId, startSeq))
      : undefined
  const plan = planSubmission(name, input, { registry, doc, seen, opId, personChanges })
  const shown = plan.refused.flatMap((refusal) => (refusal.current ? [refusal.current] : []))
  if (plan.ops.length === 0) {
    return { output: describeOutcome(name, plan, null, { registry, doc }), seen: seeBlocks(seen, shown) }
  }
  const result = await docs.submitOps(
    turn.docId,
    { opId, actor: "agent", ops: plan.ops },
    { turnId: turn.turnId, guard: turnGuard(turn) },
  )
  await writeParts([docOpPart(result.applied)])
  return {
    output: describeOutcome(name, plan, result, { registry, doc }),
    seen: seeBlocks(seeResult(seen, result), shown),
  }
}

/** Blocks noted to the agent already, at the revision noted (-1 for a removal). */
export type NotedRevisions = Readonly<Record<string, number>>

/**
 * The note for the next model step: blocks the person changed since the agent last saw them,
 * each mentioned once per revision. The note does not count as seen: it is a one-line preview, so
 * the agent still has to read a block before it may change it.
 */
export async function changesNoteStep(
  turn: TurnRef,
  seen: SeenRevisions,
  noted: NotedRevisions,
): Promise<{ note: string | null; noted: NotedRevisions }> {
  "use step"
  const doc = await requireDoc(turn.docId)
  const changes = changesSinceSeen(doc, seen)
  const fresh = {
    changed: changes.changed.filter((block) => noted[block.id] !== block.v),
    added: changes.added.filter((block) => noted[block.id] !== block.v),
    removed: changes.removed.filter((id) => noted[id] !== -1),
  }
  const next = { ...noted }
  for (const block of [...fresh.changed, ...fresh.added]) next[block.id] = block.v
  for (const id of fresh.removed) next[id] = -1
  return { note: changesNote(fresh), noted: next }
}

/**
 * Saves exactly what the client was shown: writes a marker to the run's stream, then folds the
 * stream up to that marker into the assistant message. Idempotent (deterministic id, upsert).
 * A read or save that fails records a pending save while the turn still holds the lock, so the
 * next snapshot read rebuilds the reply from the stream.
 */
export async function persistTurnStep(args: { chatId: string; turnId: string; runId: string; stopped: boolean }): Promise<boolean> {
  "use step"
  const { chats } = await stores()
  const markerId = `persist:${args.turnId}`
  await writeParts([{ type: "turn-marker", id: markerId }])
  try {
    const streamed = await readTurnMessage({ runId: args.runId, turnId: args.turnId, untilMarker: markerId })
    if (!streamed) return false
    const message = finalizeTurnMessage(streamed, {
      turnId: args.turnId,
      kind: "turn",
      createdAt: new Date().toISOString(),
      ...(args.stopped ? { stopped: true } : {}),
    })
    if (!hasContent(message)) return false
    return await chats.saveTurnMessage(args.chatId, args.turnId, message)
  } catch (error) {
    console.error(`[chat ${args.chatId}] could not save turn ${args.turnId}; recording a pending save`, error)
    await chats.markPendingSave(args.chatId, args.turnId, args.runId)
    return false
  }
}

export async function markIdleStep(chatId: string, turnId: string): Promise<void> {
  "use step"
  await (await stores()).chats.releaseTurn(chatId, turnId, { status: "idle" })
}

/** Releases the lock as failed; `notifyStream` also tells the client on the run's stream. */
export async function markFailedStep(chatId: string, turnId: string, error: string, notifyStream: boolean): Promise<void> {
  "use step"
  if (notifyStream) await writeParts([{ type: "turn-error", errorText: error }])
  await (await stores()).chats.releaseTurn(chatId, turnId, { status: "failed", lastError: error.slice(0, 500) })
}

/**
 * Tells the client the turn failed without releasing the lock: the reply is neither saved nor
 * recorded as pending, so the heal path rebuilds it from the stream once the run is over.
 */
export async function notifyTurnErrorStep(error: string): Promise<void> {
  "use step"
  await writeParts([{ type: "turn-error", errorText: error }])
}

export async function closeTurnStreamStep(): Promise<void> {
  "use step"
  await getWritable<ChatStreamPart>().close()
}
