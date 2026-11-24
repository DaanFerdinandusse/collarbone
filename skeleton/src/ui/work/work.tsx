// The agent-work visuals the editor and the transcript share: the placeholder card (ghost), the
// "Agent is writing" chip on a locked block, ghost ink with its caret, and the jump-to-latest pill.
// The styles live in work.css and read only the fixed --color-work-* tokens.

import { ArrowDown } from "lucide-react"
import type { CSSProperties, ReactNode } from "react"

/** Footprints shorter than this are one line of prose: one bone, no caption. */
const LINE_GHOST_MAX = 64

/**
 * A ghost's lifecycle as a data attribute on the element that holds it:
 * pending (aura and shimmer) -> settling (the real content assembles under a lifting veil) -> settled.
 */
export type GhostPhase = "pending" | "settling" | "settled"

interface GhostCardProps {
  /** The block type, for typed bones (`data-ghost-type`). */
  type: string
  /** The footprint reserved while the block streams: the block's `skeleton.minHeight`. */
  minHeight: number
  /** A small caption naming what is forming ("Stay"). */
  label?: string
  phase?: GhostPhase
  /** The real block, rendered under the veil while settling. */
  children?: ReactNode
}

/**
 * The placeholder card for a block the agent is still writing: the block's reserved footprint, the
 * work wash, faint bones and a slow shimmer. When `phase` turns to settling, the children appear
 * under the veil and the veil lifts, so arrival is a fill, not a shove.
 */
export function GhostCard({ type, minHeight, label, phase = "pending", children }: GhostCardProps) {
  return (
    <div
      className="cb-ghost"
      data-ghost={phase}
      data-ghost-type={type}
      data-ghost-size={minHeight < LINE_GHOST_MAX ? "line" : undefined}
      style={{ "--ghost-min-height": `${minHeight}px` } as CSSProperties}
      aria-busy={phase === "pending"}
      aria-label={phase === "pending" ? `${label ?? "A block"} is being written` : undefined}
    >
      {phase === "pending" && label && (
        <span className="cb-ghost-label" aria-hidden>
          {label}
        </span>
      )}
      {phase !== "pending" && children}
    </div>
  )
}

/** The chip on the block the agent is changing; the block itself wears `data-agent-active`. */
export function WritingChip({ children = "Agent is writing" }: { children?: ReactNode }) {
  return (
    <span className="cb-writing-chip" role="status">
      <span className="cb-writing-dot" aria-hidden />
      {children}
    </span>
  )
}

/** Prose the agent is typing: faint ink on a pale highlight, with a caret that blinks once idle. */
export function GhostInk({ text, idle = false }: { text: string; idle?: boolean }) {
  return (
    <span className="cb-ghost-ink" data-idle={idle ? "" : undefined}>
      {text}
      <span className="cb-ghost-caret" aria-hidden />
    </span>
  )
}

interface JumpPillProps {
  visible: boolean
  onJump(): void
  children?: ReactNode
}

/** Floats over a scrolling pane when the action is out of view; it never takes layout space. */
export function JumpPill({ visible, onJump, children = "Jump to latest" }: JumpPillProps) {
  return (
    <div className="cb-jump-seat" data-visible={visible ? "" : undefined}>
      <button type="button" className="cb-jump-pill" onClick={onJump} tabIndex={visible ? 0 : -1} aria-hidden={!visible}>
        <ArrowDown aria-hidden />
        {children}
      </button>
    </div>
  )
}
