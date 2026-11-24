// The read-only renderer: one document, no editor. Used by the read page, the print page (PDF), the block
// contract tests and the PDF tests. It holds no state and uses no hooks, so it renders on the server.

import type { ReactNode } from "react"

import type { DocContext } from "../blocks/define-block"
import type { BlockEntry, Registry } from "../blocks/registry"
import { isEmptyTextBlock, InlineText, TextBlockBody } from "../blocks/text-render"
import type { Block, Doc } from "../doc"
import { isGhostId } from "../doc/ids"
import type { InlineContent } from "../doc/text"

export type DocumentViewMode = "read" | "print"

export interface DocumentViewProps {
  doc: Pick<Doc, "blocks">
  registry: Registry
  mode: DocumentViewMode
  /** What the blocks read as `doc`; the document itself unless a test renders one block of a larger one. */
  context?: DocContext
}

interface Shown {
  block: Block
  entry: BlockEntry
  data: unknown
}

type Group =
  | { kind: "block"; item: Shown }
  | { kind: "list"; ordered: boolean; items: Shown[] }
  | { kind: "keep"; members: Shown[]; keepWithNext: boolean }

/**
 * The class names that carry a block's pagination rules (print.css). Inside a keep group the group keeps the
 * blocks together, so a member gets no keep-with-next.
 */
export function wrapperClass(entry: BlockEntry, base = "cb-block", inKeepGroup = false): string {
  const classes = [base, `cb-${entry.kind}`]
  if (entry.pdf.keepTogether) classes.push("cb-keep-together")
  if (entry.pdf.keepWithNext && !inKeepGroup) classes.push("cb-keep-with-next")
  return classes.join(" ")
}

function wrapperProps(item: Shown, className: string) {
  return { className, "data-block-id": item.block.id, "data-block-type": item.block.type }
}

/** Blocks that can be shown: no ghosts, known types, valid data, no empty text blocks. */
function shownBlocks(blocks: readonly Block[], registry: Registry): Shown[] {
  const shown: Shown[] = []
  for (const block of blocks) {
    if (isGhostId(block.id)) continue
    const entry = registry.entry(block.type)
    if (!entry) {
      console.error(`[collarbone] skipped block ${block.id}: unknown type "${block.type}"`)
      continue
    }
    const parsed = registry.validate(block.type, block.data)
    if (!parsed.ok) {
      console.error(`[collarbone] skipped block ${block.id}: ${parsed.message}`)
      continue
    }
    if (registry.isText(block.type) && isEmptyTextBlock(block.type, parsed.data)) continue
    shown.push({ block, entry, data: parsed.data })
  }
  return shown
}

/** Consecutive bullet (or numbered) items form one list, so numbering restarts after any other block. */
function groupBlocks(shown: readonly Shown[]): Group[] {
  const groups: Group[] = []
  for (const item of shown) {
    const listType = item.block.type === "bullet" || item.block.type === "numbered" ? item.block.type : null
    const last = groups.at(-1)
    if (listType && last?.kind === "list" && last.ordered === (listType === "numbered")) {
      last.items.push(item)
    } else if (listType) {
      groups.push({ kind: "list", ordered: listType === "numbered", items: [item] })
    } else {
      groups.push({ kind: "block", item })
    }
  }
  return keepGroups(groups)
}

/**
 * Keep groups: wrappers with break-inside: avoid around a run of keep-with-next blocks (headings) and, when it is
 * a keep-together block (a card), the block that follows.
 *
 * With break-after: avoid on each heading alone, Chromium sees several equal "avoid"s when the heading and the
 * card do not fit together, or when two or more headings come in a row, and may split the card or leave a
 * heading at a page foot. As a group: when it fits on a page it stays together; when it does not, Chromium drops
 * the group's avoid (taller than a page) and breaks between its blocks, never inside the card. A group without
 * its follower carries the keep-with-next itself. A single heading before a paragraph keeps its own
 * break-after: avoid, which Chromium honours.
 */
function keepGroups(groups: readonly Group[]): Group[] {
  const out: Group[] = []
  let run: Shown[] = []
  const flush = (atEnd: boolean) => {
    if (run.length > 1) out.push({ kind: "keep", members: run, keepWithNext: !atEnd })
    else if (run.length === 1) out.push({ kind: "block", item: run[0] })
    run = []
  }
  for (const group of groups) {
    if (group.kind === "block" && group.item.entry.pdf.keepWithNext) {
      run.push(group.item)
    } else if (group.kind === "block" && group.item.entry.pdf.keepTogether && run.length) {
      out.push({ kind: "keep", members: [...run, group.item], keepWithNext: false })
      run = []
    } else {
      flush(false)
      out.push(group)
    }
  }
  flush(true)
  return out
}

function CustomBlock({ item, mode, inKeepGroup, context }: { item: Shown; mode: DocumentViewMode; inKeepGroup: boolean; context: DocContext }): ReactNode {
  const definition = item.entry.definition
  if (!definition) return null
  let content: ReactNode
  // Called as a function so one block that throws renders nothing instead of failing the page (promise 5).
  try {
    content = definition.Render({ data: item.data as Record<string, unknown>, mode, doc: context })
  } catch (error) {
    console.error(`[collarbone] block ${item.block.id} (${item.block.type}) failed to render`, error)
    return null
  }
  if (content === null || content === undefined || content === false) return null
  return <div {...wrapperProps(item, wrapperClass(item.entry, "cb-block", inKeepGroup))}>{content}</div>
}

function TextBlock({ item, inKeepGroup }: { item: Shown; inKeepGroup: boolean }): ReactNode {
  const type = item.block.type as "paragraph" | "heading" | "quote" | "divider"
  return (
    <div {...wrapperProps(item, wrapperClass(item.entry, "cb-block", inKeepGroup))}>
      <TextBlockBody type={type} data={item.data} />
    </div>
  )
}

function List({ ordered, items }: { ordered: boolean; items: Shown[] }): ReactNode {
  const Tag = ordered ? "ol" : "ul"
  return (
    <Tag className={`cb-list ${ordered ? "cb-ol" : "cb-ul"}`}>
      {items.map((item) => (
        <li key={item.block.id} {...wrapperProps(item, wrapperClass(item.entry, "cb-block cb-li"))}>
          <InlineText content={(item.data as { text: InlineContent[] }).text} />
        </li>
      ))}
    </Tag>
  )
}

/**
 * `splitAt` seams: each seam stays whole, so a block taller than a page breaks only between seams.
 * Selectors come from block definitions (code, not data).
 */
function splitRules(shown: readonly Shown[]): string {
  const rules = new Map<string, string>()
  for (const { entry } of shown) {
    const selector = entry.pdf.splitAt
    if (!selector || rules.has(entry.type)) continue
    rules.set(entry.type, `.cb-doc [data-block-type="${entry.type}"] :is(${selector}){break-inside:avoid}`)
  }
  return [...rules.values()].join("\n").replaceAll("<", "\\3c ")
}

function SingleBlock({
  item,
  mode,
  context,
  inKeepGroup = false,
}: {
  item: Shown
  mode: DocumentViewMode
  context: DocContext
  inKeepGroup?: boolean
}): ReactNode {
  return item.entry.kind === "text" ? (
    <TextBlock item={item} inKeepGroup={inKeepGroup} />
  ) : (
    <CustomBlock item={item} mode={mode} inKeepGroup={inKeepGroup} context={context} />
  )
}

export function DocumentView({ doc, registry, mode, context = doc }: DocumentViewProps): ReactNode {
  const shown = shownBlocks(doc.blocks, registry)
  const css = splitRules(shown)
  return (
    <>
      {css ? <style>{css}</style> : null}
      <article className="cb-doc" data-mode={mode}>
        {groupBlocks(shown).map((group) => {
          switch (group.kind) {
            case "list":
              return <List key={group.items[0].block.id} ordered={group.ordered} items={group.items} />
            case "keep":
              return (
                <div key={group.members[0].block.id} className={group.keepWithNext ? "cb-keep-group cb-keep-with-next" : "cb-keep-group"}>
                  {group.members.map((item) => (
                    <SingleBlock key={item.block.id} item={item} mode={mode} inKeepGroup context={context} />
                  ))}
                </div>
              )
            case "block":
              return <SingleBlock key={group.item.block.id} item={group.item} mode={mode} context={context} />
          }
        })}
      </article>
    </>
  )
}
