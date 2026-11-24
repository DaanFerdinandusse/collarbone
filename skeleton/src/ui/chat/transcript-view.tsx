"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import type { ChatStatus } from "../../client/types"
import { JumpPill } from "../work/work"
import { AgentMessage, UserMessage, WorkingIndicator } from "./messages"
import type { LabelContext } from "./tool-labels"
import { isLive, isWaiting, type TranscriptItem } from "./transcript"

/** Within this distance of the bottom the transcript keeps following new content. */
const STICK_PX = 48

interface TranscriptViewProps {
  items: TranscriptItem[]
  status: ChatStatus
  agentName: string
  labels: LabelContext
  /** Shown when there is nothing yet. */
  empty: ReactNode
}

export function TranscriptView({ items, status, agentName, labels, empty }: TranscriptViewProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [atBottom, setAtBottom] = useState(true)
  // Rows present at mount are history: they render without entrance choreography.
  const [history] = useState(() => new Set(items.map((item) => item.key)))

  const toBottom = useCallback(() => {
    const el = viewport.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])

  useEffect(() => {
    const el = content.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      if (stick.current) toBottom()
    })
    observer.observe(el)
    toBottom()
    return () => observer.disconnect()
  }, [toBottom])

  function onScroll() {
    const el = viewport.current
    if (!el) return
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_PX
    stick.current = bottom
    setAtBottom(bottom)
  }

  const live = isLive(status)
  return (
    <div className="cb-transcript">
      <div ref={viewport} className="cb-transcript-viewport" onScroll={onScroll}>
        <div ref={content} className="cb-transcript-content" role="log" aria-label="Conversation" aria-live="off">
          {items.length === 0 && !live
            ? empty
            : items.map((item) =>
                item.kind === "user" ? (
                  <UserMessage key={item.key} text={item.text} attachments={item.attachments} instant={history.has(item.key)} />
                ) : (
                  <AgentMessage
                    key={item.key}
                    name={agentName}
                    parts={item.parts}
                    labels={labels}
                    instant={history.has(item.key)}
                  />
                ),
              )}
          <WorkingIndicator active={isWaiting(items, status)} />
        </div>
      </div>
      <JumpPill
        visible={live && !atBottom}
        onJump={() => {
          stick.current = true
          setAtBottom(true)
          viewport.current?.scrollTo({ top: viewport.current.scrollHeight, behavior: "smooth" })
        }}
      />
    </div>
  )
}
