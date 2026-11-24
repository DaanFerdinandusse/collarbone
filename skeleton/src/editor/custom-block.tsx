"use client"

// A custom block inside the editor: the block's own Render in mode "edit", with a real BlockEdit while
// the block is not locked (contract section 5). Its data lives in the BlockNote prop `data` (JSON);
// edit.set merges a patch into it and writes the prop, which the editor reports as the person's change.

import { Component, createContext, useContext, type ReactNode } from "react"
import type { z } from "zod"

import type { BlockEdit, DocContext, TextFieldKey, TextFieldOptions } from "../blocks/define-block"
import type { BlockEntry } from "../blocks/registry"
import { FieldText } from "./field-text"

/** What the editor's block views read: which blocks the agent is changing right now. */
export interface EditorWork {
  lockedIds: ReadonlySet<string>
}

export const EditorWorkContext = createContext<EditorWork>({ lockedIds: new Set() })

/** The document the editor shows, for blocks that read other blocks (a total over the line items). */
export const EditorDocContext = createContext<DocContext>({ blocks: [] })

/** The part of the BlockNote editor a custom block's edit seam needs. */
export interface BlockWriter {
  readonly isEditable: boolean
  getBlock(id: string): { props: Record<string, unknown> } | undefined
  updateBlock(id: string, update: { props: { data: string } }): unknown
}

export function parseDataProp(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") return {}
  try {
    const data = JSON.parse(value) as unknown
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function acceptsUndefined(entry: BlockEntry, field: string): boolean {
  const schema = (entry.schema.shape as Record<string, z.ZodType | undefined>)[field]
  return schema?.safeParse(undefined).success ?? true
}

/** The edit seam of one block: every change reads the block's current data first, so quick edits never race. */
export function createBlockEdit(writer: BlockWriter, id: string, entry: BlockEntry): BlockEdit<Record<string, unknown>> {
  const set = (patch: Partial<Record<string, unknown>>) => {
    const current = parseDataProp(writer.getBlock(id)?.props.data)
    // JSON drops undefined values, so `set({ field: undefined })` clears an optional field.
    writer.updateBlock(id, { props: { data: JSON.stringify({ ...current, ...patch }) } })
  }
  return {
    set,
    text(field: TextFieldKey<Record<string, unknown>>, options?: TextFieldOptions) {
      const value = parseDataProp(writer.getBlock(id)?.props.data)[field]
      return (
        <FieldText
          value={typeof value === "string" ? value : ""}
          placeholder={options?.placeholder}
          multiline={options?.multiline}
          onChange={(text) => set({ [field]: text === "" && acceptsUndefined(entry, field) ? undefined : text })}
        />
      )
    },
  }
}

class RenderBoundary extends Component<{ type: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: unknown): void {
    console.error(`[collarbone] a ${this.props.type} block failed to render in the editor`, error)
  }

  override render(): ReactNode {
    return this.state.failed ? <QuietCard>This block could not be shown.</QuietCard> : this.props.children
  }
}

export function QuietCard({ children }: { children: ReactNode }) {
  return (
    <div className="cb-editor-quiet-card" contentEditable={false}>
      {children}
    </div>
  )
}

export function CustomBlockView({ entry, block, writer }: { entry: BlockEntry; block: { id: string; props: Record<string, unknown> }; writer: BlockWriter }) {
  const { lockedIds } = useContext(EditorWorkContext)
  const doc = useContext(EditorDocContext)
  const definition = entry.definition
  if (!definition) return null
  const raw = parseDataProp(block.props.data)
  const parsed = entry.schema.safeParse(raw)
  // While the person is mid-edit the data may not parse yet (a required field emptied); render it as is.
  const data = (parsed.success ? parsed.data : raw) as Record<string, unknown>
  const locked = lockedIds.has(block.id)
  const edit = locked || !writer.isEditable ? undefined : createBlockEdit(writer, block.id, entry)
  const { Render } = definition
  return (
    <div className="cb-block cb-custom" data-block-type={entry.type}>
      <RenderBoundary type={entry.type}>
        <Render data={data} mode="edit" edit={edit} doc={doc} />
      </RenderBoundary>
    </div>
  )
}

export function UnsupportedBlockView({ blockType }: { blockType: string }) {
  return (
    <QuietCard>
      <span className="cb-label">Unsupported block</span> {blockType || "unknown"}
    </QuietCard>
  )
}
