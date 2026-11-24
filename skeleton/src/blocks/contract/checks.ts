// The four block-contract properties for one piece of block data. Each returns short violation lines; an empty
// list means the data passes.

import type { TextBlockType } from "../../doc/text"
import { contentBox, pageGeometry } from "../../print/page-geometry"
import type { BlockEntry } from "../registry"
import { isEmptyTextBlock } from "../text-render"
import { openMeasurePage, type MeasurePage } from "./browser"
import { allStrings, getAt, isEmptyValue, setAt, storageProblem } from "./data"
import type { FrameReport } from "./measure"
import { blockHtml, type Placeholders } from "./render"
import { printCss, type Target } from "./targets"
import type { Variant } from "./variants"

export const MOBILE = 390
export const DESKTOP = 1024

export interface CheckContext {
  target: Target
  screen: MeasurePage
  print: MeasurePage
  /** The width of the printable area of the PDF page, in CSS pixels. */
  printWidth: number
  close(): Promise<void>
}

export async function openContext(target: Target): Promise<CheckContext> {
  const [screen, print] = await Promise.all([openMeasurePage(target.css, "screen"), openMeasurePage(target.css, "print")])
  return {
    target,
    screen,
    print,
    printWidth: Math.floor(contentBox(pageGeometry(printCss())).width),
    close: async () => {
      await Promise.all([screen.close(), print.close()])
    },
  }
}

const label = (frame: FrameReport, printWidth: number): string =>
  frame.width === printWidth ? `print (${printWidth}px)` : `${frame.width}px`

async function renders(ctx: CheckContext, variant: Variant): Promise<{ read: FrameReport[]; print: FrameReport }> {
  const { registry } = ctx.target
  const [read, [print]] = await Promise.all([
    ctx.screen.measure(blockHtml(registry, variant.type, variant.data, "read"), [MOBILE, DESKTOP]),
    ctx.print.measure(blockHtml(registry, variant.type, variant.data, "print"), [ctx.printWidth]),
  ])
  return { read, print }
}

/** Property 1: the data parses and survives storage. */
export function storageViolations(ctx: Pick<CheckContext, "target">, variant: Variant): string[] {
  const problem = storageProblem(ctx.target.registry, variant.type, variant.data)
  return problem ? [problem] : []
}

/** Property 2: nothing leaves the container or clips its text, at 390 px, 1024 px and the print width. */
export async function overflowViolations(ctx: CheckContext, variant: Variant): Promise<string[]> {
  const { read, print } = await renders(ctx, variant)
  return [...read, print].flatMap((frame) => frame.overflow.map((line) => `at ${label(frame, ctx.printWidth)}: ${line}`))
}

function blockIsEmpty(entry: BlockEntry, data: unknown): boolean {
  return entry.kind === "text" ? isEmptyTextBlock(entry.type as TextBlockType, data) : isEmptyValue(data)
}

const PLACEHOLDER_LEAKS = ["undefined", "null", "NaN", "[object Object]", "Invalid Date"]

/**
 * Property 3: read and print show no editable element, no placeholder text and no empty field shell, and an
 * empty block shows nothing. A shell is a visible [data-field] element whose field is empty or which shows
 * no text and no media.
 */
export async function placeholderViolations(ctx: CheckContext, entry: BlockEntry, variant: Variant, placeholders: Placeholders): Promise<string[]> {
  const { read, print } = await renders(ctx, variant)
  const strings = [...allStrings(variant.data), placeholders.chrome].map((s) => s.toLowerCase())
  const legitimate = (text: string) => strings.some((s) => s.includes(text.toLowerCase()))
  const out: string[] = []
  for (const frame of [read[0], print]) {
    const where = frame === print ? "print" : "read"
    if (!frame.rendered) continue
    if (blockIsEmpty(entry, variant.data) && !frame.blank) out.push(`${where}: every field is empty but the block shows "${frame.text.slice(0, 40)}"`)
    for (const element of frame.editables) out.push(`${where}: editable element ${element}`)
    const lower = frame.text.toLowerCase()
    for (const text of [...placeholders.texts, ...PLACEHOLDER_LEAKS]) {
      if (lower.includes(text.toLowerCase()) && !legitimate(text)) out.push(`${where}: shows placeholder text "${text}"`)
    }
    for (const field of frame.fields) {
      const path = field.path.split(".").map((key) => (/^\d+$/.test(key) ? Number(key) : key))
      if (!(String(path[0]) in entry.schema.shape)) {
        out.push(`${where}: ${field.element} names no field of the schema (data-field must be a path such as "title" or "rows.0.note")`)
      } else if (isEmptyValue(getAt(variant.data, path))) {
        out.push(`${where}: ${field.element} is shown although field "${field.path}" is empty`)
      } else if (field.empty) {
        out.push(`${where}: ${field.element} is an empty field shell`)
      }
    }
  }
  return out
}

/**
 * Property 3, the marking rule: an optional top-level field whose removal changes what the reader sees must be
 * marked with data-field, or the empty-shell check cannot see it.
 */
export async function unmarkedFieldViolations(ctx: CheckContext, entry: BlockEntry, variant: Variant): Promise<string[]> {
  if (entry.kind === "text" || variant.data === null || typeof variant.data !== "object") return []
  const { registry } = ctx.target
  const [full] = await ctx.screen.measure(blockHtml(registry, variant.type, variant.data, "read"), [DESKTOP])
  const out: string[] = []
  for (const key of Object.keys(variant.data)) {
    const without = setAt(variant.data, [key], undefined)
    if (isEmptyValue((variant.data as Record<string, unknown>)[key]) || !registry.validate(variant.type, without).ok) continue
    const marked = full.fields.some((field) => field.path === key || field.path.startsWith(`${key}.`))
    if (marked) continue
    const [reduced] = await ctx.screen.measure(blockHtml(registry, variant.type, without, "read"), [DESKTOP])
    if (reduced.text !== full.text) out.push(`optional field "${key}" is shown but no element carries data-field="${key}"`)
  }
  return out
}

const words = (text: string): string[] => text.normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean)

/** Property 4: desktop, mobile and print show the same words in the same order. */
export async function parityViolations(ctx: CheckContext, variant: Variant): Promise<string[]> {
  const { read, print } = await renders(ctx, variant)
  const [mobile, desktop] = read
  const reference = words(desktop.text)
  const out: string[] = []
  for (const [name, frame] of [["mobile (390px)", mobile], ["print", print]] as const) {
    const other = words(frame.text)
    const at = reference.findIndex((word, i) => other[i] !== word)
    const index = at === -1 && other.length !== reference.length ? reference.length : at
    if (index === -1) continue
    const context = (list: string[]) => `"${list.slice(Math.max(0, index - 2), index + 3).join(" ").slice(0, 60)}"`
    out.push(`${name} differs from desktop (1024px) at word ${index + 1}: desktop ${context(reference)}, ${name} ${context(other)}`)
  }
  return out
}
