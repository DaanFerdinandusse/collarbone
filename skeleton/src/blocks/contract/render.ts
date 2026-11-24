// Static HTML of one block through the real read-only renderer, and the placeholders a block declares.

import { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { DocumentView, type DocumentViewMode } from "../../print/document-view"
import type { BlockEdit, DocContext, TextFieldOptions } from "../define-block"
import type { BlockEntry, Registry } from "../registry"

/** A block's Render threw: the document view would quietly show nothing, the kit reports it. */
export class RenderFailure extends Error {
  override name = "RenderFailure"
}

/** The document view of a document that holds just this block. Throws RenderFailure when Render throws. */
export function blockHtml(registry: Registry, type: string, data: unknown, mode: DocumentViewMode): string {
  const definition = registry.definition(type)
  const context = contextFor(registry, type, data)
  if (definition) {
    try {
      renderToStaticMarkup(createElement(() => definition.Render({ data: data as Record<string, unknown>, mode, doc: context })))
    } catch (error) {
      throw new RenderFailure(`Render throws in ${mode} mode: ${(error as Error).message}`)
    }
  }
  const doc = { blocks: [{ id: "b0", type, data, v: 1, by: "agent" as const }] }
  return renderToStaticMarkup(createElement(DocumentView, { doc, registry, mode, context }))
}

/** What the block reads as `doc` in the kit: its `fixtureDoc` blocks, then the block itself. */
export function contextFor(registry: Registry, type: string, data: unknown): DocContext {
  const before = registry.definition(type)?.fixtureDoc ?? []
  return { blocks: [...before.map((block, index) => ({ id: `ctx${index}`, type: block.type, data: block.data })), { id: "b0", type, data }] }
}

export interface Placeholders {
  /** Texts passed as `edit.text(field, { placeholder })`. */
  texts: string[]
  /** The block's own text in edit mode with the field values in place of the placeholders (labels and such). */
  chrome: string
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

function markupText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, code: string) =>
      code.startsWith("#x") ? String.fromCodePoint(parseInt(code.slice(2), 16))
      : code.startsWith("#") ? String.fromCodePoint(Number(code.slice(1)))
      : (ENTITIES[code] ?? match),
    )
    .replace(/\s+/g, " ")
}

/**
 * The placeholders a block declares, found by rendering it in edit mode with a recording `edit` that shows the
 * field's value. Text that edit mode shows anyway (a label equal to a placeholder) is chrome, not a placeholder.
 */
export function declaredPlaceholders(entry: BlockEntry, samples: readonly unknown[]): Placeholders {
  const definition = entry.definition
  const texts = new Set<string>()
  const chrome: string[] = []
  if (!definition) return { texts: [], chrome: "" }
  for (const data of samples) {
    const edit: BlockEdit<Record<string, unknown>> = {
      set: () => undefined,
      text(field: string, options?: TextFieldOptions): ReactNode {
        if (options?.placeholder?.trim()) texts.add(options.placeholder.trim())
        const value = (data as Record<string, unknown>)[field]
        return typeof value === "string" ? value : ""
      },
    }
    try {
      const html = renderToStaticMarkup(
        createElement(() => definition.Render({ data: data as Record<string, unknown>, mode: "edit", edit, doc: selfContext(entry, data) })),
      )
      chrome.push(markupText(html))
    } catch {
      // A block may need the editor around it in edit mode; then it declares nothing we can see here.
    }
  }
  return { texts: [...texts], chrome: chrome.join(" ") }
}

function selfContext(entry: BlockEntry, data: unknown): DocContext {
  const before = entry.definition?.fixtureDoc ?? []
  return { blocks: [...before.map((block, index) => ({ id: `ctx${index}`, type: block.type, data: block.data })), { id: "b0", type: entry.type, data }] }
}
