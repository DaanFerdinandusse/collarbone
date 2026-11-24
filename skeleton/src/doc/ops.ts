// applyOps: the one place where a submission changes a document. Pure and deterministic.
//
// Each op is resolved against the working document (validated, anchors resolved) and then
// applied with `applyResolvedOp`. The log stores the RESOLVED ops, and the client replays them
// with the same `applyResolvedOp`, so server and client cannot drift (see replay.ts).

import { z } from "zod"

import { jsonEqual } from "./equal"
import { isGhostId, isValidBlockId } from "./ids"
import { outline } from "./outline"
import { storableProblem } from "./storable"
import type {
  Actor,
  Applied,
  ApplyResult,
  Block,
  BlockId,
  DataValidation,
  DataValidator,
  Doc,
  LogEntry,
  Op,
  RejectReason,
  Rejected,
  Submission,
  SubmitResult,
} from "./types"

const idField = z.string().min(1).max(200)

/** The most ops one submission may carry; takeFlush splits a larger edit (a big paste). */
export const MAX_OPS_PER_SUBMISSION = 500
const revision = z.number().int().nonnegative()

/** The shape of one op. Data is checked separately, by block type. */
export const opSchema: z.ZodType<Op> = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("insert"),
    block: z.object({ id: idField, type: z.string().min(1).max(100), data: z.unknown() }),
    after: idField.nullable(),
  }),
  z.object({ kind: z.literal("update"), id: idField, data: z.unknown(), expectedV: revision.optional() }),
  z.object({ kind: z.literal("remove"), id: idField, expectedV: revision.optional() }),
  z.object({ kind: z.literal("move"), id: idField, after: idField.nullable() }),
]) as z.ZodType<Op>

/**
 * A submission at an HTTP or tool boundary. Ops are only checked to be an array here; each op is
 * validated on its own inside applyOps, so one malformed op never rejects its siblings.
 */
export const submissionSchema = z.object({
  opId: z
    .string()
    .min(1)
    .max(200)
    .refine((id) => storableProblem(id) === null, "opId contains a NUL character or a broken surrogate pair."),
  actor: z.enum(["agent", "human"]),
  ops: z.array(z.custom<Op>(() => true)).max(MAX_OPS_PER_SUBMISSION),
})

type Resolution = { op: Op } | { reject: Omit<Rejected, "index" | "op"> }

export function applyOps(doc: Doc, submission: Submission, registry: DataValidator): ApplyResult {
  // Never default an unknown actor to "human": that would hand it the person's right of way.
  if (submission.actor !== "agent" && submission.actor !== "human") {
    throw new TypeError(`applyOps: unknown actor ${JSON.stringify(submission.actor)}.`)
  }
  const actor: Actor = submission.actor
  const accepted: Op[] = []
  const rejected: Rejected[] = []
  let blocks = doc.blocks
  const ops: readonly unknown[] = Array.isArray(submission.ops) ? submission.ops : []

  ops.forEach((raw, index) => {
    const resolution = resolveOp(blocks, raw, actor, registry)
    if ("reject" in resolution) {
      rejected.push({ index, op: raw, ...resolution.reject })
    } else {
      blocks = applyResolvedOp(blocks, resolution.op, actor)
      accepted.push(resolution.op)
    }
  })

  const applied: Applied = { seq: doc.seq + 1, opId: submission.opId, actor, ops: accepted }
  return { doc: { ...doc, blocks, seq: applied.seq }, applied, rejected }
}

function reject(reason: RejectReason, message: string, extra?: Pick<Rejected, "current" | "outline">): Resolution {
  return { reject: { reason, message, ...extra } }
}

function findBlock(blocks: readonly Block[], id: BlockId): Block | undefined {
  return blocks.find((block) => block.id === id)
}

function lastIdExcept(blocks: readonly Block[], except: BlockId | null): BlockId | null {
  for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].id !== except) return blocks[i].id
  return null
}

function namesGhost(op: Op): boolean {
  switch (op.kind) {
    case "insert":
      return isGhostId(op.block.id) || isGhostId(op.after)
    case "move":
      return isGhostId(op.id) || isGhostId(op.after)
    default:
      return isGhostId(op.id)
  }
}

/**
 * Where an insert or move lands. Missing anchor: an agent gets `anchor-missing` with the outline
 * (it re-anchors in the same turn); a person's block goes to the end (typing is never dropped).
 */
function resolveAnchor(
  blocks: readonly Block[],
  after: BlockId | null,
  actor: Actor,
  moving: BlockId | null,
): { after: BlockId | null } | { missing: true } {
  if (after === null) return { after: null }
  if (after !== moving && findBlock(blocks, after)) return { after }
  if (actor === "agent") return { missing: true }
  return { after: lastIdExcept(blocks, moving) }
}

/** The registry's parse, plus the check that the parsed data is storable as jsonb exactly. */
function validateData(registry: DataValidator, type: string, data: unknown): DataValidation {
  const valid = registry.validate(type, data)
  if (!valid.ok) return valid
  const problem = storableProblem(valid.data)
  return problem ? { ok: false, reason: "invalid-data", message: `Invalid ${type} data: ${problem}` } : valid
}

function resolveOp(blocks: readonly Block[], raw: unknown, actor: Actor, registry: DataValidator): Resolution {
  const parsed = opSchema.safeParse(raw)
  if (!parsed.success) return reject("invalid-op", `Malformed op: ${z.prettifyError(parsed.error)}`)
  const op = parsed.data
  if (namesGhost(op)) return reject("ghost-id", "Ids starting with \"ghost-\" are placeholders and are never stored.")

  switch (op.kind) {
    case "insert": {
      const { id, type } = op.block
      if (!isValidBlockId(id)) return reject("invalid-op", `Block id "${id}" must be 1 to 64 of A-Z, a-z, 0-9, _ or -.`)
      const existing = findBlock(blocks, id)
      if (existing) return reject("duplicate-id", `A block with id "${id}" already exists.`, { current: existing })
      const valid = validateData(registry, type, op.block.data)
      if (!valid.ok) return reject(valid.reason, valid.message)
      const anchor = resolveAnchor(blocks, op.after, actor, null)
      if ("missing" in anchor) {
        return reject("anchor-missing", `No block "${op.after}" to insert after.`, { outline: outline(blocks) })
      }
      return { op: { kind: "insert", block: { id, type, data: valid.data }, after: anchor.after } }
    }
    case "update":
    case "remove": {
      const current = findBlock(blocks, op.id)
      if (!current) {
        return reject("not-found", `No block "${op.id}".`, actor === "agent" ? { outline: outline(blocks) } : undefined)
      }
      // The person wins: a human op is accepted whatever revision it was based on.
      if (actor === "agent" && op.expectedV !== current.v) {
        return reject(
          "conflict",
          `Block "${op.id}" is at v${current.v}${current.by === "human" ? " (changed by the person)" : ""}; ` +
            `you sent expectedV ${op.expectedV ?? "(none)"}. Read the current block and decide again.`,
          { current },
        )
      }
      if (op.kind === "remove") return { op: { kind: "remove", id: op.id } }
      const valid = validateData(registry, current.type, op.data)
      if (!valid.ok) return reject(valid.reason, valid.message)
      return {
        op: {
          kind: "update",
          id: op.id,
          data: valid.data,
          ...(actor === "human" ? { changed: changedFields(current.data, valid.data) } : {}),
        },
      }
    }
    case "move": {
      if (op.after === op.id) return reject("invalid-op", "A block cannot be moved after itself.")
      if (!findBlock(blocks, op.id)) {
        return reject("not-found", `No block "${op.id}".`, actor === "agent" ? { outline: outline(blocks) } : undefined)
      }
      const anchor = resolveAnchor(blocks, op.after, actor, op.id)
      if ("missing" in anchor) {
        return reject("anchor-missing", `No block "${op.after}" to move after.`, { outline: outline(blocks) })
      }
      return { op: { kind: "move", id: op.id, after: anchor.after } }
    }
  }
}

function insertAfter(blocks: readonly Block[], block: Block, after: BlockId | null): Block[] {
  const index = after === null ? 0 : blocks.findIndex((b) => b.id === after) + 1
  // An anchor that vanished can only happen when replaying onto a diverged copy: append.
  const at = after !== null && index === 0 ? blocks.length : index
  return [...blocks.slice(0, at), block, ...blocks.slice(at)]
}

/**
 * Applies one already-resolved op. Never validates; tolerant so that replaying onto a copy is
 * idempotent: an insert of an existing id, or an update/remove/move of a missing id, is skipped.
 */
export function applyResolvedOp(blocks: readonly Block[], op: Op, actor: Actor): Block[] {
  switch (op.kind) {
    case "insert": {
      if (findBlock(blocks, op.block.id)) return [...blocks]
      return insertAfter(blocks, { ...op.block, v: 1, by: actor }, op.after)
    }
    case "update":
      return blocks.map((block) => (block.id === op.id ? { ...block, data: op.data, v: block.v + 1, by: actor } : block))
    case "remove":
      return blocks.filter((block) => block.id !== op.id)
    case "move": {
      const block = findBlock(blocks, op.id)
      if (!block) return [...blocks]
      return insertAfter(
        blocks.filter((b) => b.id !== op.id),
        block,
        op.after,
      )
    }
  }
}

/** Applies one log entry (resolved ops) to a document and advances its seq. */
export function applyEntry(doc: Doc, entry: Applied): Doc {
  const blocks = entry.ops.reduce<Block[]>((acc, op) => applyResolvedOp(acc, op, entry.actor), doc.blocks)
  return { ...doc, blocks, seq: entry.seq }
}

// ---------------------------------------------------------------------------
// The log in memory: the same rules the database store follows, used by tests and models.

export interface LogState {
  doc: Doc
  log: LogEntry[]
}

/**
 * Commits a submission to a document and its log. A submission whose opId is already in the log
 * returns the stored result and changes nothing (promise 3).
 */
export function commitSubmission(
  state: LogState,
  submission: Submission,
  registry: DataValidator,
): { state: LogState; result: SubmitResult } {
  const known = state.log.find((entry) => entry.opId === submission.opId)
  if (known) return { state, result: { ...resultOf(known), duplicate: true } }
  const { doc, applied, rejected } = applyOps(state.doc, submission, registry)
  return {
    state: { doc, log: [...state.log, { ...applied, rejected }] },
    result: { applied, rejected, duplicate: false },
  }
}

export function resultOf(entry: LogEntry): Omit<SubmitResult, "duplicate"> {
  const { rejected, ...applied } = entry
  return { applied, rejected }
}

/** The top-level fields that differ between two versions of a block's data, sorted. */
export function changedFields(before: unknown, after: unknown): string[] {
  const a = isPlainRecord(before) ? before : {}
  const b = isPlainRecord(after) ? after : {}
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => !jsonEqual(a[key], b[key])).sort()
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * The fields of each block that the person changed in these log entries. The agent's tool step
 * reads the entries since its turn began: what the person typed during the run stays for that run.
 */
export function personChangedFields(entries: readonly Applied[]): Map<BlockId, Set<string>> {
  const fields = new Map<BlockId, Set<string>>()
  for (const entry of entries) {
    if (entry.actor !== "human") continue
    for (const op of entry.ops) {
      if (op.kind !== "update" || !op.changed?.length) continue
      const set = fields.get(op.id) ?? new Set<string>()
      for (const field of op.changed) set.add(field)
      fields.set(op.id, set)
    }
  }
  return fields
}
