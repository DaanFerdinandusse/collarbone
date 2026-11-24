"use client"

// What a ghost looks like inside the editor: the block's reserved footprint with the work aura, filling
// in as its fields arrive. Prose types in as ghost ink. A custom block shows its own read render once
// the fields that have arrived satisfy its schema, so the card that settles is the card that formed.

import type { CSSProperties } from "react"

import type { DocContext } from "../blocks/define-block"
import type { Registry } from "../blocks/registry"
import type { Ghost } from "../client/types"
import { inlineText, type InlineContent } from "../doc/text"
import { GhostCard, GhostInk } from "../ui/work/work"

function GhostText({ ghost, minHeight }: { ghost: Ghost; minHeight: number }) {
  const data = ghost.data as { text?: InlineContent[]; level?: 1 | 2 | 3 }
  const text = inlineText(data.text ?? [])
  if (ghost.type === "divider" || text === "") return <GhostCard type={ghost.type} minHeight={Math.min(minHeight, 32)} />
  const ink = <GhostInk text={text} idle={ghost.complete} />
  switch (ghost.type) {
    case "heading": {
      const level = data.level ?? 2
      const Tag = (["h1", "h2", "h3"] as const)[level - 1]
      return <Tag className={`cb-h cb-h${level}`}>{ink}</Tag>
    }
    case "quote":
      return (
        <blockquote className="cb-quote">
          <p>{ink}</p>
        </blockquote>
      )
    case "bullet":
    case "numbered":
      return <p className="cb-p cb-editor-ghost-item" data-list={ghost.type}>{ink}</p>
    default:
      return <p className="cb-p">{ink}</p>
  }
}

function GhostBlock({ ghost, registry, doc }: { ghost: Ghost; registry: Registry; doc: DocContext }) {
  const entry = registry.entry(ghost.type)
  if (!entry) return null
  const minHeight = entry.skeleton.minHeight
  if (entry.kind === "text") {
    return (
      <div className="cb-editor-ghost" data-ghost-kind="text" data-ghost-type={ghost.type} data-ghost-id={ghost.id}>
        <GhostText ghost={ghost} minHeight={minHeight} />
      </div>
    )
  }
  const parsed = entry.schema.safeParse(ghost.data)
  let content: ReturnType<NonNullable<typeof entry.definition>["Render"]> = null
  if (parsed.success && entry.definition) {
    try {
      content = entry.definition.Render({ data: parsed.data, mode: "read", doc })
    } catch {
      content = null
    }
  }
  return (
    <div className="cb-editor-ghost" data-ghost-kind="custom" data-ghost-type={ghost.type} data-ghost-id={ghost.id}>
      {content ? (
        <div
          className="cb-ghost"
          data-ghost="pending"
          data-ghost-fill=""
          data-ghost-type={ghost.type}
          style={{ "--ghost-min-height": `${minHeight}px` } as CSSProperties}
          aria-busy
          aria-label={`${entry.title} is being written`}
        >
          <div className="cb-block cb-custom" data-block-type={entry.type}>
            {content}
          </div>
        </div>
      ) : (
        <GhostCard type={ghost.type} minHeight={minHeight} label={entry.title} />
      )}
    </div>
  )
}

/** One tool call's ghosts, in order: the content of one widget in the editor. */
export function GhostGroup({ ghosts, registry, doc }: { ghosts: readonly Ghost[]; registry: Registry; doc: DocContext }) {
  return ghosts.map((ghost) => <GhostBlock key={ghost.id} ghost={ghost} registry={registry} doc={doc} />)
}
