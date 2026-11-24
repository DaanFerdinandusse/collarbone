"use client"

import { Check, FileText, Monitor, Smartphone } from "lucide-react"
import type { ReactNode } from "react"
import type { SaveState } from "../../client/types"

export type DocView = "desktop" | "mobile" | "pdf"

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "Saved",
  saving: "Saving",
  offline: "Offline · not saved yet",
  error: "Not saved",
}

/** The document's save state, in a seat of fixed size so the header never shifts. */
export function SaveStatus({ state }: { state: SaveState }) {
  return (
    <span className="cb-save" data-state={state} role="status" aria-live="polite">
      {state === "saved" ? <Check aria-hidden className="cb-save-check" strokeWidth={2.25} /> : <span className="cb-save-dot" aria-hidden />}
      <span className="cb-save-text">{SAVE_TEXT[state]}</span>
    </span>
  )
}

const VIEWS: { view: DocView; label: string; icon: ReactNode }[] = [
  { view: "desktop", label: "Desktop", icon: <Monitor aria-hidden /> },
  { view: "mobile", label: "Mobile", icon: <Smartphone aria-hidden /> },
  { view: "pdf", label: "PDF", icon: <FileText aria-hidden /> },
]

/** Desktop / Mobile / PDF. Labels hide in a narrow dock; the icons and accessible names stay. */
export function ViewSwitch({ view, onChange }: { view: DocView; onChange(view: DocView): void }) {
  return (
    <div className="cb-seg" role="group" aria-label="Document view">
      {VIEWS.map((item) => (
        <button
          key={item.view}
          type="button"
          className="cb-seg-button"
          aria-pressed={view === item.view}
          aria-label={item.label}
          title={item.label}
          onClick={() => onChange(item.view)}
        >
          {item.icon}
          <span className="cb-seg-label" aria-hidden>
            {item.label}
          </span>
        </button>
      ))}
    </div>
  )
}
