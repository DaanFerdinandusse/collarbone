"use client"

import { useEffect, useRef, useState } from "react"
import type { ChatStatus } from "../../client/types"

export interface Banner {
  tone: "quiet" | "calm" | "error"
  text: string
}

/** How long "Back online · nothing lost" stays after the connection returns. */
const RECOVERED_MS = 3600

/** The banner for a session state; `recovered` is true just after an offline or reconnecting spell. */
export function bannerFor(status: ChatStatus, error: string | null, recovered: boolean): Banner | null {
  if (status === "offline") return { tone: "quiet", text: "Offline · agent still working" }
  if (status === "reconnecting") return { tone: "quiet", text: "Reconnecting · agent still working" }
  if (status === "error") return { tone: "error", text: error?.trim() || "Something went wrong. Your document is safe." }
  if (recovered) return { tone: "calm", text: "Back online · nothing lost" }
  return null
}

function useRecovered(status: ChatStatus): boolean {
  const [recovered, setRecovered] = useState(false)
  const previous = useRef(status)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    const wasDown = previous.current === "offline" || previous.current === "reconnecting"
    previous.current = status
    const isDown = status === "offline" || status === "reconnecting" || status === "error"
    // A shown notice keeps its own timer through later changes (a turn may finish while it shows).
    if (!isDown && !wasDown) return
    clearTimeout(hideTimer.current)
    const next = !isDown
    const show = setTimeout(() => setRecovered(next), 0)
    if (next) hideTimer.current = setTimeout(() => setRecovered(false), RECOVERED_MS)
    return () => clearTimeout(show)
  }, [status])
  useEffect(() => () => clearTimeout(hideTimer.current), [])
  return recovered
}

/**
 * Connection and error notices. They float over the bottom of the transcript, so they never push
 * the conversation around, and they are announced politely.
 */
export function ChatBanner({ status, error }: { status: ChatStatus; error: string | null }) {
  const banner = bannerFor(status, error, useRecovered(status))
  return (
    <div className="cb-banner-seat" aria-live="polite">
      {banner && (
        <div className="cb-banner" data-tone={banner.tone} key={banner.text}>
          <span className="cb-banner-dot" aria-hidden />
          {banner.text}
        </div>
      )}
    </div>
  )
}
