"use client"

import { useEffect, useRef, useState } from "react"

/** Backlog drains in about this long, whatever its size: big chunks never stall, small ones never jump. */
const TIME_CONSTANT_MS = 200

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/**
 * Paces streamed text so it flows in instead of arriving in bursts. Text present at mount shows at
 * once (history, reload); only text that arrives later is paced, and the tail keeps draining after
 * the stream ends. Reduced motion shows everything at once.
 */
export function useTypewriter(text: string): string {
  const [shown, setShown] = useState(text.length)
  const shownRef = useRef(text.length)
  const targetRef = useRef(text.length)
  const frameRef = useRef(0)

  useEffect(() => {
    targetRef.current = text.length
    if (frameRef.current) return
    let last = performance.now()
    const tick = (now: number) => {
      const target = targetRef.current
      if (shownRef.current > target || prefersReducedMotion()) {
        shownRef.current = target
      } else {
        const advance = Math.max(2, Math.ceil(((target - shownRef.current) * (now - last)) / TIME_CONSTANT_MS))
        shownRef.current = Math.min(target, shownRef.current + advance)
      }
      last = now
      setShown(shownRef.current)
      frameRef.current = shownRef.current < target ? requestAnimationFrame(tick) : 0
    }
    frameRef.current = requestAnimationFrame(tick)
  }, [text.length])

  useEffect(() => {
    const frames = frameRef
    return () => {
      cancelAnimationFrame(frames.current)
      frames.current = 0
    }
  }, [])

  return text.slice(0, Math.min(shown, text.length))
}
