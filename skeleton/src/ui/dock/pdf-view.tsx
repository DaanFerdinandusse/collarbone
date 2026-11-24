"use client"

import { Download, RotateCw } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { PdfPages } from "./pdf-pages"

/** Changes arrive in bursts while the agent writes; wait for a quiet moment before re-rendering. */
const REGENERATE_QUIET_MS = 900

interface PdfFile {
  url: string
  data: ArrayBuffer
  seq: number
}

type Phase = "loading" | "ready" | "error"

export function pdfUrl(docId: string, seq: number): string {
  return `/api/docs/${encodeURIComponent(docId)}/pdf?seq=${seq}`
}

interface PdfViewProps {
  docId: string
  /** The document revision; a new one regenerates the PDF. */
  seq: number
  title: string
}

/**
 * The real PDF (the print route through headless Chromium), drawn page by page on the dock's
 * surface. The previous file stays on screen while a newer one renders, with a quiet "Updating"
 * note; the first render shows a blank sheet. Download saves the file on screen.
 */
export function PdfView({ docId, seq, title }: PdfViewProps) {
  const [file, setFile] = useState<PdfFile | null>(null)
  const [phase, setPhase] = useState<Phase>("loading")
  const [attempt, setAttempt] = useState(0)
  const [rendered, setRendered] = useState(false)
  const urls = useRef(new Set<string>())

  const shownSeq = file?.seq ?? null
  const stale = shownSeq !== seq
  useEffect(() => {
    if (!stale && attempt === 0) return
    const controller = new AbortController()
    const delay = shownSeq === null || attempt > 0 ? 0 : REGENERATE_QUIET_MS
    const timer = setTimeout(async () => {
      setPhase("loading")
      try {
        const response = await fetch(pdfUrl(docId, seq), { signal: controller.signal })
        if (!response.ok) throw new Error(`PDF request failed (${response.status})`)
        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        urls.current.add(url)
        setFile({ url, data: await blob.arrayBuffer(), seq })
      } catch (error) {
        if (controller.signal.aborted) return
        console.error("[collarbone] PDF preview failed", error)
        setPhase("error")
      } finally {
        setAttempt(0)
      }
    }, delay)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [attempt, docId, seq, shownSeq, stale])

  useEffect(() => {
    const created = urls.current
    return () => created.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const status = phase === "error" ? "The PDF could not be made" : phase === "loading" || stale ? (file ? "Updating" : "Preparing the PDF") : "Up to date"
  return (
    <div className="cb-pdf" data-phase={phase === "ready" && stale ? "loading" : phase}>
      <div className="cb-pdf-bar">
        <span className="cb-pdf-status" role="status" aria-live="polite">
          {status}
        </span>
        {phase === "error" && (
          <button type="button" className="cb-text-button" onClick={() => setAttempt((n) => n + 1)}>
            <RotateCw aria-hidden />
            Try again
          </button>
        )}
        <a
          className="cb-button cb-button-secondary"
          href={file?.url}
          download={`${title || "Document"}.pdf`}
          aria-disabled={!file}
          onClick={(event) => {
            if (!file) event.preventDefault()
          }}
        >
          <Download aria-hidden />
          Download
        </a>
      </div>
      <div className="cb-pdf-stage">
        {file && (
          <PdfPages
            data={file.data}
            title={title}
            onRendered={() => {
              setRendered(true)
              setPhase("ready")
            }}
            onError={(error) => {
              console.error("[collarbone] PDF preview failed", error)
              setPhase("error")
            }}
          />
        )}
        {!rendered && (
          <div className="cb-pdf-sheet" aria-hidden>
            <span className="cb-pdf-line" />
            <span className="cb-pdf-line" />
            <span className="cb-pdf-line cb-pdf-line-short" />
          </div>
        )}
      </div>
    </div>
  )
}
