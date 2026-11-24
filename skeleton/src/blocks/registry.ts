// createRegistry: everything the engine derives from the list of block definitions.
// Mistakes in a block file fail here, loudly, when the app config is imported.

import { z } from "zod"

import { jsonEqual } from "../doc/equal"
import { GHOST_PREFIX } from "../doc/ids"
import { TEXT_BLOCK_TYPES, isTextBlockType, type TextBlockType } from "../doc/text"
import type { DataValidation, DataValidator } from "../doc/types"
import type { AnyBlockDefinition, BlockPdfOptions, BlockSchema } from "./define-block"
import { previewData, type BlockPreview } from "./preview"
import { TEXT_BLOCKS } from "./text-blocks"
import { WRITE_BLOCKS_ACCEPTED } from "./limits"

/** One registered block type, text or custom, in a uniform shape. */
export interface BlockEntry {
  type: string
  title: string
  kind: "text" | "custom"
  agent: { whenToUse: string; avoidWhen?: string }
  schema: BlockSchema
  pdf: Required<Pick<BlockPdfOptions, "keepTogether" | "keepWithNext">> & Pick<BlockPdfOptions, "splitAt">
  skeleton: { minHeight: number }
  /** Custom blocks only. */
  definition?: AnyBlockDefinition
}

/** What the agent writes for one block: the type plus the block's data fields. */
export type BlockItem = { type: string } & Record<string, unknown>

export interface ToolInputSchemas {
  write_blocks: z.ZodType<{ after: string | null; blocks: BlockItem[] }>
  update_block: z.ZodType<{ id: string; data: BlockItem }>
  remove_block: z.ZodType<{ id: string }>
  move_block: z.ZodType<{ id: string; after: string | null }>
  read_document: z.ZodType<Record<string, never>>
}

export interface Registry extends DataValidator {
  /** Text blocks first, then custom blocks in registration order (also the insert menu order). */
  readonly entries: readonly BlockEntry[]
  readonly textTypes: readonly TextBlockType[]
  readonly customTypes: readonly string[]
  /** `{ type, ...data }`, a discriminated union on `type` over every registered block. */
  readonly blockItemSchema: z.ZodType<BlockItem>
  readonly toolInputSchemas: ToolInputSchemas
  /** The block catalog for the agent's system prompt. */
  readonly catalog: string
  has(type: string): boolean
  isText(type: string): type is TextBlockType
  entry(type: string): BlockEntry | undefined
  definition(type: string): AnyBlockDefinition | undefined
  /** Parses data with the schema of its type; the output is what gets stored. */
  validate(type: string, data: unknown): DataValidation
  /**
   * A ghost's data while its tool input streams: the fields that already parse. Null for an
   * unknown type. Never stored; commit only through applyOps.
   */
  preview(type: string, partial: unknown): BlockPreview | null
  /** Splits an agent item into the block type and its (unparsed) data. */
  itemToBlock(item: BlockItem): { type: string; data: Record<string, unknown> }
  blockToItem(block: { type: string; data: unknown }): BlockItem
}

export class RegistryError extends Error {
  override name = "RegistryError"
}

/** Names the editor (BlockNote) or the engine already uses for something else. */
export const RESERVED_BLOCK_TYPES: readonly string[] = [
  ...TEXT_BLOCK_TYPES,
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "codeBlock",
  "table",
  "image",
  "video",
  "audio",
  "file",
  "pageBreak",
  "text",
  "link",
  "ghost",
  "block",
  "doc",
  "document",
]

const TYPE_PATTERN = /^[a-z][A-Za-z0-9]{0,47}$/
const REQUIRED_FIXTURES = ["typical", "minimal", "extreme"] as const
const DEFAULT_MIN_HEIGHT = 96

export function createRegistry(blocks: readonly AnyBlockDefinition[]): Registry {
  const custom = blocks.map(checkDefinition)
  const seen = new Set<string>()
  for (const entry of custom) {
    if (seen.has(entry.type)) throw new RegistryError(`Block type "${entry.type}" is registered twice.`)
    seen.add(entry.type)
  }

  const entries: BlockEntry[] = [
    ...TEXT_BLOCKS.map(
      (info): BlockEntry => ({
        type: info.type,
        title: info.title,
        kind: "text",
        agent: info.agent,
        schema: info.schema,
        pdf: { keepTogether: info.pdf.keepTogether ?? false, keepWithNext: info.pdf.keepWithNext ?? false },
        skeleton: info.skeleton,
      }),
    ),
    ...custom,
  ]
  const byType = new Map(entries.map((entry) => [entry.type, entry]))

  const validate = (type: string, data: unknown): DataValidation => {
    const entry = byType.get(type)
    if (!entry) {
      return { ok: false, reason: "unknown-type", message: `Unknown block type "${type}". Known: ${[...byType.keys()].join(", ")}.` }
    }
    const parsed = entry.schema.safeParse(data)
    return parsed.success
      ? { ok: true, data: parsed.data }
      : { ok: false, reason: "invalid-data", message: `Invalid ${type} data: ${z.prettifyError(parsed.error)}` }
  }

  const blockItemSchema = buildItemSchema(entries)
  const anchor = z.string().nullable()

  return {
    entries,
    textTypes: [...TEXT_BLOCK_TYPES],
    customTypes: custom.map((entry) => entry.type),
    blockItemSchema,
    toolInputSchemas: {
      write_blocks: z.object({
        // Declared before `blocks` on purpose: tool input streams in property order, and the
        // client needs the anchor to place ghosts from the first item on.
        after: anchor.describe("Id of the block to insert after; null inserts at the top."),
        // The agent is asked for WRITE_BLOCKS_ASKED blocks per call (the schema the model sees says
        // so, see the agent's load step); a call that overshoots a little is still taken.
        blocks: z.array(blockItemSchema).min(1).max(WRITE_BLOCKS_ACCEPTED),
      }),
      update_block: z.object({
        id: z.string().describe("Id of the block to change."),
        data: blockItemSchema.describe("The complete new content of the block, with its type."),
      }),
      remove_block: z.object({ id: z.string() }),
      move_block: z.object({
        id: z.string(),
        after: anchor.describe("Id of the block to move after; null moves it to the top."),
      }),
      read_document: z.object({}) as z.ZodType<Record<string, never>>,
    },
    catalog: buildCatalog(entries),
    has: (type) => byType.has(type),
    isText: (type): type is TextBlockType => isTextBlockType(type),
    entry: (type) => byType.get(type),
    definition: (type) => byType.get(type)?.definition,
    validate,
    preview: (type, partial) => {
      const entry = byType.get(type)
      return entry ? previewData(entry.schema, partial) : null
    },
    itemToBlock: ({ type, ...data }) => ({ type, data }),
    blockToItem: (block) => {
      const data = block.data !== null && typeof block.data === "object" ? (block.data as Record<string, unknown>) : {}
      return { ...data, type: block.type }
    },
  }
}

function checkDefinition(definition: AnyBlockDefinition): BlockEntry {
  const where = `Block "${String(definition?.type)}"`
  if (typeof definition?.type !== "string" || !TYPE_PATTERN.test(definition.type)) {
    throw new RegistryError(`${where}: type must be camelCase letters and digits, starting with a lowercase letter.`)
  }
  if (RESERVED_BLOCK_TYPES.includes(definition.type) || definition.type.startsWith(GHOST_PREFIX.slice(0, -1))) {
    throw new RegistryError(`${where}: "${definition.type}" is a reserved name.`)
  }
  if (!definition.title?.trim()) throw new RegistryError(`${where}: title is required.`)
  if (!definition.agent?.whenToUse?.trim()) throw new RegistryError(`${where}: agent.whenToUse is required.`)
  if (!(definition.schema instanceof z.ZodObject)) throw new RegistryError(`${where}: schema must be a z.object(...).`)
  if ("type" in definition.schema.shape) {
    throw new RegistryError(`${where}: the schema may not have a field named "type" (the agent writes { type, ...data }).`)
  }
  if (typeof definition.Render !== "function") throw new RegistryError(`${where}: Render is required.`)
  const caught = findCatch(definition.schema, "schema")
  if (caught) {
    throw new RegistryError(
      `${where}: ${caught} uses .catch(), which would store a stand-in for invalid data. Let invalid data fail instead.`,
    )
  }

  const fixtures = (definition.fixtures ?? {}) as Record<string, unknown>
  for (const name of REQUIRED_FIXTURES) {
    if (!(name in fixtures)) throw new RegistryError(`${where}: fixture "${name}" is missing (typical, minimal and extreme are required).`)
  }
  for (const [name, fixture] of Object.entries(fixtures)) checkFixture(definition, where, name, fixture)

  return {
    type: definition.type,
    title: definition.title,
    kind: "custom",
    agent: definition.agent,
    schema: definition.schema,
    pdf: {
      keepTogether: definition.pdf?.keepTogether ?? false,
      keepWithNext: definition.pdf?.keepWithNext ?? false,
      ...(definition.pdf?.splitAt ? { splitAt: definition.pdf.splitAt } : {}),
    },
    skeleton: { minHeight: definition.skeleton?.minHeight ?? DEFAULT_MIN_HEIGHT },
    definition,
  }
}

type DefLike = { type?: string } & Record<string, unknown>

/**
 * The path of a `.catch()` anywhere in a schema, or null. Walks zod's internal definitions
 * (`_zod.def`): object shapes, wrappers, arrays, unions, records, tuples, pipes, intersections.
 */
function findCatch(schema: unknown, path: string, seen = new Set<unknown>()): string | null {
  const def = (schema as { _zod?: { def?: DefLike } } | null)?._zod?.def
  if (!def || seen.has(schema)) return null
  seen.add(schema)
  if (def.type === "catch") return path
  const children: [string, unknown][] = []
  if (def.type === "object") {
    for (const [key, value] of Object.entries((def.shape ?? {}) as Record<string, unknown>)) children.push([`${path}.${key}`, value])
  }
  for (const key of ["innerType", "element", "valueType", "in", "out", "left", "right", "rest"]) {
    if (def[key]) children.push([path, def[key]])
  }
  for (const key of ["options", "items"]) {
    if (Array.isArray(def[key])) for (const item of def[key] as unknown[]) children.push([path, item])
  }
  for (const [childPath, child] of children) {
    const found = findCatch(child, childPath, seen)
    if (found) return found
  }
  return null
}

/** A fixture must parse, and its parsed form must survive JSON storage and parse to itself. */
function checkFixture(definition: AnyBlockDefinition, where: string, name: string, fixture: unknown): void {
  const first = definition.schema.safeParse(fixture)
  if (!first.success) {
    throw new RegistryError(`${where}: fixture "${name}" does not satisfy the schema: ${z.prettifyError(first.error)}`)
  }
  const stored: unknown = JSON.parse(JSON.stringify(first.data))
  const second = definition.schema.safeParse(stored)
  if (!second.success || !jsonEqual(second.data, first.data) || !jsonEqual(stored, first.data)) {
    throw new RegistryError(
      `${where}: fixture "${name}" does not survive storage (parse, JSON round trip, parse again must give the same data).`,
    )
  }
}

function buildItemSchema(entries: readonly BlockEntry[]): z.ZodType<BlockItem> {
  // Built from the shape, so object-level refinements are not part of the tool schema; applyOps
  // still validates with the full schema.
  const variants = entries.map((entry) =>
    z.object({ type: z.literal(entry.type), ...entry.schema.shape }).describe(describeEntry(entry)),
  )
  const [first, ...rest] = variants
  return z.discriminatedUnion("type", [first, ...rest]) as unknown as z.ZodType<BlockItem>
}

function describeEntry(entry: BlockEntry): string {
  return entry.agent.avoidWhen
    ? `${entry.title}: ${entry.agent.whenToUse} Not for: ${entry.agent.avoidWhen}`
    : `${entry.title}: ${entry.agent.whenToUse}`
}

function buildCatalog(entries: readonly BlockEntry[]): string {
  const lines = entries.map((entry) => `- ${entry.type}: ${describeEntry(entry)}`)
  return ["Block types you can write (fields are in the write_blocks tool schema):", ...lines].join("\n")
}
