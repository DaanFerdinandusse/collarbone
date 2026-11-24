"use client"

import { Check, ChevronDown } from "lucide-react"
import { useId, useState } from "react"
import { StreamReveal } from "../stream-reveal"
import type { StepStatus, ToolDescription } from "./tool-labels"

export function StatusGlyph({ status }: { status: StepStatus }) {
  if (status === "done") return <Check className="cb-glyph cb-glyph-done" aria-hidden strokeWidth={2.25} />
  if (status === "error") return <span className="cb-glyph cb-glyph-error" aria-hidden />
  if (status === "active") return <span className="cb-glyph cb-glyph-active" aria-hidden />
  return <span className="cb-glyph cb-glyph-waiting" aria-hidden />
}

const STATUS_TEXT: Record<StepStatus, string> = {
  waiting: "Waiting",
  active: "In progress",
  done: "Done",
  error: "Did not complete",
}

/**
 * One agent step. The same element lives from the first streamed byte to the settled summary, so
 * the row morphs in place: the per-block list is open while the agent writes and folds away when the
 * step settles (the person can open it again).
 */
export function ToolRow({ description, instant }: { description: ToolDescription; instant?: boolean }) {
  const { title, status, lines, notes } = description
  const [pinned, setPinned] = useState<boolean | null>(null)
  const listId = useId()
  const settled = status === "done" || status === "error"
  const hasList = lines.length > 1
  const open = hasList && (pinned ?? !settled)

  return (
    <div className="cb-step" data-status={status} data-has-list={hasList ? "" : undefined}>
      <div className="cb-step-head">
        <span className="cb-step-glyph">
          <StatusGlyph status={status} />
        </span>
        <span className="cb-step-title" key={title}>
          {title}
          <span className="cb-visually-hidden">, {STATUS_TEXT[status]}</span>
        </span>
        {hasList && (
          <button
            type="button"
            className="cb-step-toggle"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={open ? "Hide the blocks" : "Show the blocks"}
            onClick={() => setPinned(!open)}
          >
            <span className="cb-step-count">{lines.length} blocks</span>
            <ChevronDown aria-hidden className="cb-step-chevron" />
          </button>
        )}
      </div>
      {hasList && (
        <StreamReveal open={open} instant={instant}>
          <ul className="cb-step-lines" id={listId}>
            {lines.map((line) => (
              <li key={line.key} className="cb-step-line" data-status={line.status}>
                <StatusGlyph status={line.status} />
                <span>{line.label}</span>
              </li>
            ))}
          </ul>
        </StreamReveal>
      )}
      {notes.map((note) => (
        <p key={note} className="cb-step-note">
          {note}
        </p>
      ))}
    </div>
  )
}
