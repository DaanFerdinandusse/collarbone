import type { ReactNode } from "react"
import type { z } from "zod"

/** One render for every surface: the editor, the read page (desktop and mobile) and the PDF. */
export type RenderMode = "edit" | "read" | "print"

/** Keys of T whose value is a string (or an optional string): the fields `edit.text` can edit. */
export type TextFieldKey<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends string ? K : never
}[keyof T] &
  string

export interface TextFieldOptions {
  placeholder?: string
  multiline?: boolean
}

/** Present only in mode "edit" and only when the agent is not writing this block. */
export interface BlockEdit<T> {
  /** Changes data; the patch is merged shallowly into the current data. */
  set(patch: Partial<T>): void
  /** An inline editable field for one string field of the data. */
  text(field: TextFieldKey<T>, options?: TextFieldOptions): ReactNode
}

/**
 * The whole document as a block may read it, in order. For content that follows from other blocks:
 * a total over the line items above it, a summary of the days. Read only; a block changes only its
 * own data. What can be computed should be computed here and never stored, so it cannot be wrong.
 */
export interface DocContext {
  blocks: readonly { id: string; type: string; data: unknown }[]
}

export interface BlockRenderProps<T> {
  data: T
  mode: RenderMode
  edit?: BlockEdit<T>
  /** The document this block is in (the block itself included). */
  doc: DocContext
}

export interface BlockPdfOptions {
  /** break-inside: avoid on the block wrapper (promise 1). */
  keepTogether?: boolean
  /** break-after: avoid (a heading stays with what follows). */
  keepWithNext?: boolean
  /** CSS selector of the inner seams where a block taller than a page may split. */
  splitAt?: string
}

/** Typical, minimal and extreme are required; extreme is the worst realistic content. */
export type BlockFixtures<Input> = {
  typical: Input
  minimal: Input
  extreme: Input
} & Record<string, Input>

/** Custom block data is a zod object, so the agent tool input can be `{ type, ...data }`. */
export type BlockSchema = z.ZodObject<z.core.$ZodShape, z.core.$ZodObjectConfig>

export interface BlockDefinition<S extends BlockSchema = BlockSchema> {
  /** camelCase, unique; the reserved names and the "ghost" prefix are refused at registration. */
  type: string
  /** Label in the insert menu and in the agent's block catalog. */
  title: string
  agent: {
    whenToUse: string
    avoidWhen?: string
  }
  /** The one data contract: what the agent writes is what is stored. */
  schema: S
  fixtures: BlockFixtures<z.input<S>>
  /**
   * For a block that reads `doc`: the other blocks that stand before it when its fixtures are
   * rendered in the contract tests (for a totals block, a table of line items).
   */
  fixtureDoc?: readonly { type: string; data: unknown }[]
  pdf?: BlockPdfOptions
  /** Footprint reserved while the block streams in (the settled layout rule). */
  skeleton?: { minHeight: number }
  Render(props: BlockRenderProps<z.output<S>>): ReactNode
}

/** A definition with its schema type erased, as stored in a registry. */
export type AnyBlockDefinition = BlockDefinition<BlockSchema>

export type BlockData<D> = D extends BlockDefinition<infer S> ? z.output<S> : never

/** Identity at runtime; gives the definition its types (data inferred from the schema). */
export function defineBlock<S extends BlockSchema>(definition: BlockDefinition<S>): BlockDefinition<S> {
  return definition
}
