"use client"

import { Plus } from "lucide-react"
import { useFormStatus } from "react-dom"

/** Submits the home page's create form; says so while the workspace is being made. */
export function NewDocumentButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className="cb-button cb-button-primary cb-button-large" disabled={pending} aria-busy={pending}>
      <span className="cb-new-disc" aria-hidden>
        <Plus strokeWidth={2.25} />
      </span>
      {pending ? "Creating…" : "New document"}
    </button>
  )
}
