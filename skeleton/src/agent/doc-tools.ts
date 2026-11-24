// What a document tool call means for the document: the ops it submits, and what the agent is told
// afterwards. Server side (the tool steps call it); pure apart from hashing.

import { createHash } from "node:crypto"

import type { Registry } from "../blocks/registry"
import { jsonEqual } from "../doc/equal"
import { documentOutline } from "../doc/outline"
import { expectedVFor, type SeenRevisions } from "../doc/seen"
import type { Block, BlockId, Doc, Op, Rejected, SubmitResult } from "../doc/types"
import type { DocToolName } from "./tools"

/** A retried tool step submits the same opId, so the store answers it with the stored result. */
export function opIdFor(turnId: string, toolCallId: string): string {
  return `${turnId}:${toolCallId}`
}

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"

/** The id of the i-th block a tool call writes: the same on every retry. */
export function blockIdFor(opId: string, index: number): BlockId {
  const digest = createHash("sha256").update(`${opId}#${index}`).digest()
  let id = ""
  for (let i = 0; i < 12; i++) id += ID_ALPHABET[digest[i] % ID_ALPHABET.length]
  return id
}

/** A block as the agent sees it in a tool result. */
export interface BlockView {
  id: BlockId
  type: string
  v: number
  by: "agent" | "human"
  data: Record<string, unknown>
}

export interface ToolRejection {
  /** write_blocks: the position of the block in the call (0-based). */
  block?: number
  id?: BlockId
  reason: string
  message: string
  /** On a conflict: the person's current version of the block. */
  current?: BlockView
  outline?: string
}

export interface ToolAccepted {
  id: BlockId
  type: string
  action: "inserted" | "updated" | "removed" | "moved"
}

export interface DocToolOutput {
  summary: string
  accepted: ToolAccepted[]
  rejected: ToolRejection[]
  /** Fields of the updated block that kept the person's value: they edited them during this turn. */
  kept?: { id: BlockId; fields: string[] }
}

/** Per block, the fields the person changed since this turn began (doc/ops personChangedFields). */
export type PersonChanges = ReadonlyMap<BlockId, ReadonlySet<string>>

export interface ReadDocumentOutput {
  outline: string
  blocks: BlockView[]
}

export interface PlannedSubmission {
  ops: Op[]
  /** For each op, the block position in a write_blocks call. */
  blockIndex: number[]
  /** Refused before submitting (the store never saw them). */
  refused: ToolRejection[]
  /** update_block: the fields that kept the person's value. */
  kept?: { id: BlockId; fields: string[] }
}

type Input = Record<string, unknown>

export function viewOf(block: Block, registry: Registry): BlockView {
  const { type: _type, ...data } = registry.blockToItem(block)
  return { id: block.id, type: block.type, v: block.v, by: block.by, data }
}

const asItem = (value: unknown) => (value ?? {}) as { type: string } & Record<string, unknown>

/** The ops of one tool call. `expectedV` always comes from what the agent has seen, never the model. */
export function planSubmission(
  name: Exclude<DocToolName, "read_document">,
  input: Input,
  {
    registry,
    doc,
    seen,
    opId,
    personChanges,
  }: { registry: Registry; doc: Doc; seen: SeenRevisions; opId: string; personChanges?: PersonChanges },
): PlannedSubmission {
  const plan: PlannedSubmission = { ops: [], blockIndex: [], refused: [] }
  const id = String(input.id ?? "")
  switch (name) {
    case "write_blocks": {
      let after = (input.after ?? null) as BlockId | null
      const items = Array.isArray(input.blocks) ? input.blocks : []
      items.forEach((raw, index) => {
        const { type, data } = registry.itemToBlock(asItem(raw))
        const valid = registry.validate(type, data)
        // An invalid block is refused here, so the next block anchors to the last good one
        // instead of failing on a missing anchor (promise 5).
        if (!valid.ok) {
          plan.refused.push({ block: index, reason: valid.reason, message: valid.message })
          return
        }
        const blockId = blockIdFor(opId, index)
        plan.ops.push({ kind: "insert", block: { id: blockId, type, data }, after })
        plan.blockIndex.push(index)
        after = blockId
      })
      return plan
    }
    case "update_block": {
      const { type, data } = registry.itemToBlock(asItem(input.data))
      const current = doc.blocks.find((block) => block.id === id)
      // An update op carries no type: applyOps validates against the stored type, and the text
      // blocks share one shape, so a paragraph sent for a quote would silently stay a quote.
      if (current && current.type !== type) {
        plan.refused.push({
          id,
          reason: "type-mismatch",
          message: `Block ${id} is a ${current.type}, not a ${type}. A block's type cannot change: remove it and write a new ${type} block instead.`,
          current: viewOf(current, registry),
        })
        return plan
      }
      // The person wins, per field: what they changed during this turn keeps their value, also
      // when the agent has read the block since. A full replacement written from an older view of
      // the block would otherwise put the old value back.
      const theirs = personChanges?.get(id)
      let next = data
      if (current && theirs?.size && isRecord(data) && isRecord(current.data)) {
        const merged: Record<string, unknown> = { ...data }
        const kept: string[] = []
        for (const field of theirs) {
          if (!jsonEqual(merged[field], current.data[field])) kept.push(field)
          if (field in current.data) merged[field] = current.data[field]
          else delete merged[field]
        }
        if (jsonEqual(merged, current.data)) {
          plan.refused.push({ id, reason: "conflict", message: EDITED_THIS_TURN, current: viewOf(current, registry) })
          return plan
        }
        next = merged
        if (kept.length > 0) plan.kept = { id, fields: kept.sort() }
      }
      plan.ops.push({ kind: "update", id, data: next, ...withExpectedV(seen, id) })
      plan.blockIndex.push(0)
      return plan
    }
    case "remove_block": {
      const current = doc.blocks.find((block) => block.id === id)
      if (current && personChanges?.get(id)?.size) {
        plan.refused.push({ id, reason: "conflict", message: EDITED_THIS_TURN, current: viewOf(current, registry) })
        return plan
      }
      plan.ops.push({ kind: "remove", id, ...withExpectedV(seen, id) })
      plan.blockIndex.push(0)
      return plan
    }
    case "move_block":
      plan.ops.push({ kind: "move", id, after: (input.after ?? null) as BlockId | null })
      plan.blockIndex.push(0)
      return plan
  }
}

const EDITED_THIS_TURN =
  "The person edited this block while you were working. Their version is kept; it is shown in `current`. Say so in one short line and move on."

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function withExpectedV(seen: SeenRevisions, id: BlockId): { expectedV?: number } {
  const v = expectedVFor(seen, id)
  return v === undefined ? {} : { expectedV: v }
}

const ACTION: Record<Op["kind"], ToolAccepted["action"]> = {
  insert: "inserted",
  update: "updated",
  remove: "removed",
  move: "moved",
}

function opTarget(op: Op): { id: BlockId; type?: string } {
  return op.kind === "insert" ? { id: op.block.id, type: op.block.type } : { id: op.id }
}

function rejectionView(rejected: Rejected, plan: PlannedSubmission, registry: Registry, write: boolean): ToolRejection {
  const op = plan.ops[rejected.index]
  return {
    ...(write ? { block: plan.blockIndex[rejected.index] } : { id: op ? opTarget(op).id : undefined }),
    reason: rejected.reason,
    message:
      rejected.reason === "conflict"
        ? "The person changed this block after you last read it. Their version is kept; it is shown in `current`."
        : rejected.message,
    ...(rejected.current ? { current: viewOf(rejected.current, registry) } : {}),
    ...(rejected.outline ? { outline: rejected.outline } : {}),
  }
}

/** What the agent is told: what was accepted, what was rejected and why. */
export function describeOutcome(
  name: Exclude<DocToolName, "read_document">,
  plan: PlannedSubmission,
  result: Pick<SubmitResult, "applied" | "rejected"> | null,
  { registry, doc }: { registry: Registry; doc: Doc },
): DocToolOutput {
  const write = name === "write_blocks"
  const typeOf = (id: BlockId) => doc.blocks.find((block) => block.id === id)?.type
  const accepted: ToolAccepted[] = (result?.applied.ops ?? []).map((op) => {
    const target = opTarget(op)
    return { id: target.id, type: target.type ?? typeOf(target.id) ?? "block", action: ACTION[op.kind] }
  })
  const rejected = [
    ...plan.refused,
    ...(result?.rejected ?? []).map((rejection) => rejectionView(rejection, plan, registry, write)),
  ].sort((a, b) => (a.block ?? 0) - (b.block ?? 0))

  const done = accepted.map((a) => `${a.id} [${a.type}]`).join(", ")
  const failed = rejected.map((r) => `${r.block !== undefined ? `block ${r.block + 1}` : (r.id ?? "op")} (${r.reason}): ${r.message}`)
  const verb = write ? "Wrote" : name === "update_block" ? "Updated" : name === "remove_block" ? "Removed" : "Moved"
  const kept = accepted.length > 0 ? plan.kept : undefined
  const summary = [
    accepted.length > 0 ? `${verb} ${done}.` : "Nothing changed.",
    ...(kept ? [`The person edited ${kept.fields.join(", ")} of ${kept.id} while you were working: their value was kept, the rest of your update is in.`] : []),
    ...(failed.length > 0 ? [`Rejected ${failed.join(" ")}`] : []),
  ].join(" ")
  return { summary, accepted, rejected, ...(kept ? { kept } : {}) }
}

export function readDocumentOutput(doc: Doc, registry: Registry): ReadDocumentOutput {
  return { outline: documentOutline(doc), blocks: doc.blocks.map((block) => viewOf(block, registry)) }
}
