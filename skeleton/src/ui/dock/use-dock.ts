"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type RefObject } from "react"
import { chatPercent, dockWidthForKey, dockWidthFromPointer, dockWidthFromRatio, OVERLAY_BREAKPOINT } from "./dock-size"

const NARROW_QUERY = `(max-width: ${OVERLAY_BREAKPOINT - 0.02}px)`
const RATIO_KEY = "collarbone.dock.ratio"
/** How long the overlay stays mounted while it animates out. */
const OVERLAY_EXIT_MS = 240

function subscribeNarrow(onChange: () => void): () => void {
  const query = window.matchMedia(NARROW_QUERY)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** True below 1024px, where the dock becomes a full-screen overlay. The server renders the wide layout. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  )
}

function readRatio(): number | null {
  try {
    const value = Number(window.localStorage.getItem(RATIO_KEY))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function writeRatio(ratio: number): void {
  try {
    window.localStorage.setItem(RATIO_KEY, String(ratio))
  } catch {
    // Storage can be unavailable (private mode); the width simply is not remembered.
  }
}

/**
 * The dock's width in pixels, measured against the row. Null until the row is measured: the CSS
 * default share applies meanwhile, so the first paint already has the final layout. The person's
 * drag is remembered as a share of the row, so it survives a different window size.
 */
export function useDockWidth(row: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState<number | null>(null)
  const [rowWidth, setRowWidth] = useState(0)
  const [dragging, setDragging] = useState(false)
  const ratio = useRef<number | null>(null)

  useEffect(() => {
    const el = row.current
    if (!el) return
    ratio.current = readRatio()
    const observer = new ResizeObserver(([entry]) => {
      const measured = entry.contentRect.width
      setRowWidth(measured)
      setWidth(dockWidthFromRatio(ratio.current, measured))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [row])

  const commit = useCallback(
    (next: number) => {
      setWidth(next)
      if (rowWidth > 0) {
        ratio.current = next / rowWidth
        writeRatio(ratio.current)
      }
    },
    [rowWidth],
  )

  const handle = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging(true)
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (!dragging || !row.current) return
      const box = row.current.getBoundingClientRect()
      setWidth(dockWidthFromPointer(event.clientX, box.right, box.width))
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      if (!dragging) return
      setDragging(false)
      event.currentTarget.releasePointerCapture(event.pointerId)
      if (width !== null) commit(width)
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (width === null) return
      const next = dockWidthForKey(event.key, width, rowWidth, event.shiftKey)
      if (next === null) return
      event.preventDefault()
      commit(next)
    },
  }

  return { width, rowWidth, dragging, handle, chatShare: width === null ? 42 : chatPercent(width, rowWidth) }
}

/** Keeps the overlay mounted while it animates out; reduced motion closes at once. */
export function useOverlayPresence(open: boolean) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    if (open) {
      const show = setTimeout(() => {
        setMounted(true)
        setClosing(false)
      }, 0)
      return () => clearTimeout(show)
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const start = setTimeout(() => setClosing(true), 0)
    const end = setTimeout(() => {
      setMounted(false)
      setClosing(false)
    }, reduced ? 0 : OVERLAY_EXIT_MS)
    return () => {
      clearTimeout(start)
      clearTimeout(end)
    }
  }, [open])
  return { mounted: mounted || open, closing: closing && !open }
}
