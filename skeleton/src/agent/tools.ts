// The document tools, built inside the workflow body from plain data: the load step returns each
// tool's input schema as JSON Schema (derived from the app's registry), so neither the app config
// nor a block file enters the workflow bundle. Each execute is a thin closure that calls a step.
//
// Validation here checks the envelope only (an array of blocks, each with a type; an id). The
// block data inside is checked per block by applyOps in the step, so one bad block is rejected on
// its own and its siblings land (promise 5); a schema check here would refuse the whole call.
//
// Must stay importable in the workflow sandbox: no server code.

import { jsonSchema, tool, type JSONSchema7, type Tool } from "ai"

import { WRITE_BLOCKS_ACCEPTED } from "../blocks/limits"

export const DOC_TOOL_NAMES = ["write_blocks", "update_block", "remove_block", "move_block", "read_document"] as const
export type DocToolName = (typeof DOC_TOOL_NAMES)[number]
export type DocToolSchemas = Record<DocToolName, JSONSchema7>

export const DOC_TOOL_DESCRIPTIONS: Record<DocToolName, string> = {
  write_blocks:
    "Insert new blocks, in order, after the block with id `after` (null inserts at the top). At most 4 blocks per call: write a longer document as several calls, one after another. Each block is { type, ...fields } for one of the block types in your instructions. The result lists the new block ids; use the last one as `after` for the next call.",
  update_block:
    "Replace the content of one block. `data` is the complete new content with the block's current type. Rejected when the person changed the block since you last read it; the result then shows the person's version.",
  remove_block: "Remove one block by id. Rejected when the person changed the block since you last read it.",
  move_block: "Move one block after the block with id `after` (null moves it to the top).",
  read_document: "Read the whole document: every block with its id, type, revision and content.",
}

type Envelope = Record<string, unknown>
type Validation = { success: true; value: Envelope } | { success: false; error: Error }

const isRecord = (value: unknown): value is Envelope => typeof value === "object" && value !== null && !Array.isArray(value)
const isId = (value: unknown) => typeof value === "string" && value.length > 0
const isAnchor = (value: unknown) => value === null || isId(value)
const isItem = (value: unknown) => isRecord(value) && typeof value.type === "string"

const ENVELOPES: Record<DocToolName, (value: Envelope) => string | null> = {
  write_blocks: (v) =>
    !isAnchor(v.after)
      ? "`after` must be a block id or null."
      : !Array.isArray(v.blocks) || v.blocks.length < 1 || v.blocks.length > WRITE_BLOCKS_ACCEPTED
        ? "`blocks` must hold 1 to 4 blocks; write more as further calls."
        : v.blocks.every(isItem)
          ? null
          : "Every block needs a `type`.",
  update_block: (v) => (!isId(v.id) ? "`id` must be a block id." : isItem(v.data) ? null : "`data` must be { type, ...fields }."),
  remove_block: (v) => (isId(v.id) ? null : "`id` must be a block id."),
  move_block: (v) => (!isId(v.id) ? "`id` must be a block id." : isAnchor(v.after) ? null : "`after` must be a block id or null."),
  read_document: () => null,
}

function envelopeValidator(name: DocToolName) {
  return (value: unknown): Validation => {
    const problem = isRecord(value) ? ENVELOPES[name](value) : "The input must be an object."
    return problem ? { success: false, error: new Error(problem) } : { success: true, value: value as Envelope }
  }
}

export function buildDocTools(
  schemas: DocToolSchemas,
  run: (name: DocToolName, input: Envelope, toolCallId: string) => Promise<unknown>,
): Record<DocToolName, Tool<Envelope, unknown>> {
  const make = (name: DocToolName) =>
    tool({
      description: DOC_TOOL_DESCRIPTIONS[name],
      inputSchema: jsonSchema<Envelope>(schemas[name], { validate: envelopeValidator(name) }),
      execute: (input, { toolCallId }) => run(name, input, toolCallId),
    })
  return {
    write_blocks: make("write_blocks"),
    update_block: make("update_block"),
    remove_block: make("remove_block"),
    move_block: make("move_block"),
    read_document: make("read_document"),
  }
}
