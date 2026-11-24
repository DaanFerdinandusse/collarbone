// What a tool row says. One description per tool call, recomputed as the call moves through its
// states, so the row morphs in place: "Writing 3 blocks" -> "Wrote Day 2, Stay, Transport".
// Never shows raw input or output; an unknown tool gets a plain single-line row.

import { STOPPED_TOOL_ERROR } from "../../client/types"
import type { ToolCall } from "./transcript"

export type StepStatus = "waiting" | "active" | "done" | "error"

export interface StepLine {
  key: string
  label: string
  status: StepStatus
}

export interface ToolDescription {
  title: string
  status: StepStatus
  /** One line per block for block writes; empty for single-block tools. */
  lines: StepLine[]
  /** Plain notes, e.g. "Kept your version of Stay". */
  notes: string[]
}

/** What the row needs to know about the document and the blocks to name things. */
export interface LabelContext {
  /** The registry title of a block type ("Stay"). */
  titleOf(type: string): string
  /** The current type and data of a block in the document, for tools that name a block by id. */
  blockOf(id: string): { type: string; data: unknown } | undefined
}

export interface Rejection {
  index: number | null
  reason: string
}

const LABEL_MAX = 32
const SUMMARY_MAX = 3

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function shorten(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > LABEL_MAX ? `${flat.slice(0, LABEL_MAX - 1).trimEnd()}…` : flat
}

/** Plain text of a text field, which streams as a string or arrives as inline content. */
function plainText(value: unknown): string {
  if (typeof value === "string") return value
  if (!Array.isArray(value)) return ""
  return value
    .map((item) => {
      const entry = record(item)
      if (!entry) return ""
      if (typeof entry.text === "string") return entry.text
      return plainText(entry.content)
    })
    .join("")
}

/**
 * A short human name for one block: a heading's words, a custom block's own `label` or `title` when
 * it is short, otherwise the block type's title.
 */
export function blockLabel(type: string | undefined, data: unknown, ctx: LabelContext): string {
  if (!type) return "Block"
  const fields = record(data)
  if (fields) {
    if (type === "heading") {
      const words = shorten(plainText(fields.text))
      if (words) return words
    }
    for (const key of ["label", "title"]) {
      const value = fields[key]
      if (typeof value === "string" && value.trim() && value.trim().length <= LABEL_MAX) return value.trim()
    }
  }
  return ctx.titleOf(type)
}

/** Joins labels for a settled summary: "Day 2, Stay, Transport" or "Day 2, Stay and 3 more". */
export function joinLabels(labels: readonly string[]): string {
  if (labels.length <= SUMMARY_MAX) return labels.join(", ")
  const rest = labels.length - (SUMMARY_MAX - 1)
  return `${labels.slice(0, SUMMARY_MAX - 1).join(", ")} and ${rest} more`
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * Reads rejected ops from a document tool's output (the runtime's DocToolOutput): `{ rejected: [...] }`,
 * each entry with a `reason` and, for write_blocks, the item's position as `block`. The store's own
 * shape (`index`, or the list under `result`) is read the same way.
 */
export function rejectionsOf(output: unknown): Rejection[] {
  const top = record(output)
  const list = top?.rejected ?? record(top?.result)?.rejected
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => {
    const item = record(entry)
    if (!item || typeof item.reason !== "string") return []
    const position = typeof item.block === "number" ? item.block : item.index
    return [{ index: typeof position === "number" ? position : null, reason: item.reason }]
  })
}

function humanize(toolName: string): string {
  const words = toolName.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase()
  return words ? words[0].toUpperCase() + words.slice(1) : "Working"
}

/** A call the person stopped before it finished: not a failure, so it reads as quiet, not red. */
function stoppedCall(call: ToolCall): boolean {
  return call.state === "output-error" && call.errorText === STOPPED_TOOL_ERROR
}

function statusOf(call: ToolCall): StepStatus {
  if (call.state === "output-error") return "error"
  if (call.state === "output-available") return "done"
  return "active"
}

function describeWrite(call: ToolCall, ctx: LabelContext): ToolDescription {
  const input = record(call.input)
  const items = Array.isArray(input?.blocks) ? input.blocks : []
  const blocks = items.flatMap((item) => {
    const entry = record(item)
    if (!entry || typeof entry.type !== "string") return []
    const { type, ...data } = entry
    return [{ type, label: blockLabel(type, data, ctx) }]
  })
  const status = statusOf(call)
  const count = blocks.length

  if (status === "error") {
    return {
      title: count ? `Could not write ${plural(count, "block", "blocks")}` : "Could not write to the document",
      status,
      lines: [],
      notes: [],
    }
  }

  if (status === "active") {
    const streaming = call.state === "input-streaming"
    return {
      title: count ? `Writing ${plural(count, "block", "blocks")}` : "Writing",
      status,
      lines: blocks.map((block, index) => ({
        key: String(index),
        label: block.label,
        // While input streams, every item before the last is complete; the last is being written.
        status: streaming && index === count - 1 ? "active" : "done",
      })),
      notes: [],
    }
  }

  const rejected = new Set(rejectionsOf(call.output).map((r) => r.index))
  const failedAll = rejected.has(null)
  const written = blocks.filter((_, index) => !failedAll && !rejected.has(index))
  const failed = blocks.filter((_, index) => failedAll || rejected.has(index))
  const title = written.length
    ? `Wrote ${joinLabels(written.map((b) => b.label))}`
    : `Could not write ${plural(count, "block", "blocks")}`
  return {
    title,
    status: written.length ? "done" : "error",
    lines: blocks.map((block, index) => ({
      key: String(index),
      label: block.label,
      status: failedAll || rejected.has(index) ? "error" : "done",
    })),
    notes: written.length && failed.length ? [`Left out ${joinLabels(failed.map((b) => b.label))}`] : [],
  }
}

/** The type the tool reported for the block it changed: names a block removed before this tab saw it. */
function reportedType(output: unknown): string | undefined {
  const accepted = record(output)?.accepted
  const first = Array.isArray(accepted) ? record(accepted[0]) : null
  return typeof first?.type === "string" ? first.type : undefined
}

const SINGLE: Record<string, { active: string; done: string }> = {
  update_block: { active: "Updating", done: "Updated" },
  remove_block: { active: "Removing", done: "Removed" },
  move_block: { active: "Moving", done: "Moved" },
}

function describeSingle(call: ToolCall, verbs: { active: string; done: string }, ctx: LabelContext): ToolDescription {
  const input = record(call.input)
  const id = typeof input?.id === "string" ? input.id : undefined
  const existing = id ? ctx.blockOf(id) : undefined
  const next = record(input?.data)
  const type = typeof next?.type === "string" ? next.type : (existing?.type ?? reportedType(call.output))
  const label = blockLabel(type, next ?? existing?.data, ctx)
  const status = statusOf(call)

  if (status === "active") return { title: `${verbs.active} ${label}`, status, lines: [], notes: [] }
  if (status === "error") return { title: `Could not change ${label}`, status, lines: [], notes: [] }

  const rejections = rejectionsOf(call.output)
  if (rejections.some((r) => r.reason === "conflict")) {
    // The person edited this block since the agent read it: their version stays (promise 8).
    return { title: `Kept your version of ${label}`, status: "done", lines: [], notes: [] }
  }
  if (rejections.length) return { title: `Could not change ${label}`, status: "error", lines: [], notes: [] }
  // The person edited some fields while the agent worked: those kept the person's value.
  const kept = record(record(call.output)?.kept)?.fields
  if (Array.isArray(kept) && kept.length > 0) {
    const fields = kept.map((field) => humanize(String(field)).toLowerCase()).join(", ")
    const theirs = blockLabel(type, existing?.data ?? next, ctx)
    return { title: `${verbs.done} ${theirs}, kept your ${fields}`, status: "done", lines: [], notes: [] }
  }
  return { title: `${verbs.done} ${label}`, status: "done", lines: [], notes: [] }
}

export function describeTool(call: ToolCall, ctx: LabelContext): ToolDescription {
  if (stoppedCall(call)) return { title: "Stopped before this step finished", status: "waiting", lines: [], notes: [] }
  if (call.toolName === "write_blocks") return describeWrite(call, ctx)
  const single = SINGLE[call.toolName]
  if (single) return describeSingle(call, single, ctx)
  const status = statusOf(call)
  if (call.toolName === "read_document") {
    return {
      title: status === "active" ? "Reading the document" : status === "error" ? "Could not read the document" : "Read the document",
      status,
      lines: [],
      notes: [],
    }
  }
  return { title: humanize(call.toolName), status, lines: [], notes: [] }
}
