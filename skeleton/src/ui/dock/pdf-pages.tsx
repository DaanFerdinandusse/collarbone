"use client"

import { useEffect, useRef, useState } from "react"

/** The sheet's widest size on screen; wider docks keep margins around it. */
const MAX_PAGE_PX = 760
const SIDE_GUTTER_PX = 24

type PdfJs = typeof import("pdfjs-dist")

let pdfjs: Promise<PdfJs> | null = null

/** pdf.js is loaded on first use, so the workspace bundle does not carry it. */
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= import("pdfjs-dist").then((module) => {
    module.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()
    return module
  })
  return pdfjs
}

interface PdfPagesProps {
  /** The PDF file's bytes; a new value renders the new file. */
  data: ArrayBuffer
  title: string
  onRendered(): void
  onError(error: unknown): void
}

/**
 * Draws every page of the PDF as a sheet on the dock's surface: the real file, shown the way the
 * rest of the shell looks (a browser's own PDF viewer brings its grey chrome and toolbar).
 */
export function PdfPages({ data, title, onRendered, onError }: PdfPagesProps) {
  const host = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const callbacks = useRef({ onRendered, onError })
  useEffect(() => {
    callbacks.current = { onRendered, onError }
  })

  useEffect(() => {
    const el = host.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.min(MAX_PAGE_PX, Math.floor(entry.contentRect.width - SIDE_GUTTER_PX * 2)))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = host.current
    if (!el || width <= 0) return
    let cancelled = false
    const run = async () => {
      const lib = await loadPdfJs()
      // pdf.js takes ownership of the buffer it is given; keep ours for later re-renders.
      const task = lib.getDocument({ data: data.slice(0) })
      const doc = await task.promise
      const canvases: HTMLCanvasElement[] = []
      try {
        for (let n = 1; n <= doc.numPages; n += 1) {
          const page = await doc.getPage(n)
          const base = page.getViewport({ scale: 1 })
          const scale = width / base.width
          const ratio = window.devicePixelRatio || 1
          const viewport = page.getViewport({ scale: scale * ratio })
          const canvas = document.createElement("canvas")
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.style.width = `${Math.floor(viewport.width / ratio)}px`
          canvas.className = "cb-pdf-page"
          canvas.setAttribute("role", "img")
          canvas.setAttribute("aria-label", `${title}, page ${n} of ${doc.numPages}`)
          await page.render({ canvas, viewport }).promise
          if (cancelled) return
          canvases.push(canvas)
        }
      } finally {
        await task.destroy()
      }
      if (cancelled) return
      // Swap all pages at once, so a re-render never shows a half-drawn document.
      el.replaceChildren(...canvases)
      callbacks.current.onRendered()
    }
    run().catch((error: unknown) => {
      if (!cancelled) callbacks.current.onError(error)
    })
    return () => {
      cancelled = true
    }
  }, [data, title, width])

  return <div ref={host} className="cb-pdf-pages" />
}
