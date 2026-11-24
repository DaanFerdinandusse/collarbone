"use client"

import { ArrowRight, FileText, ImageUp } from "lucide-react"
import { useMemo, useRef, useState, type DragEvent, type ReactNode } from "react"
import type { ChatSession } from "../../client/types"
import { AgentMark } from "../mark"
import type { Attachments } from "./attachments"
import { ChatBanner } from "./chat-banner"
import { Composer } from "./composer"
import type { LabelContext } from "./tool-labels"
import { groupTranscript, isLive } from "./transcript"
import { TranscriptView } from "./transcript-view"

function EmptyState({ starters, onStart }: { starters: readonly string[]; onStart(text: string): void }) {
  return (
    <div className="cb-empty">
      <AgentMark size={36} />
      <h2 className="cb-empty-title">Start with a sentence.</h2>
      <p className="cb-empty-line">
        Say what the document is for. The agent writes it, and you can edit any part of it while it works.
      </p>
      {starters.length > 0 && (
        <ul className="cb-starters" aria-label="Ways to start">
          {starters.map((starter) => (
            <li key={starter}>
              <button type="button" className="cb-starter" onClick={() => onStart(starter)}>
                <span>{starter}</span>
                <ArrowRight aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes("Files")
}

interface ChatColumnProps {
  title: string
  agentName: string
  chat: ChatSession
  attachments: Attachments
  labels: LabelContext
  starters: readonly string[]
  empty: boolean
  onSend(text: string, fileIds: string[]): Promise<void>
  /** Shown at the right of the top bar (the narrow-screen "Document" button). */
  actions?: ReactNode
}

/** The left pane: top bar with the document title, the transcript, and the composer pinned below. */
export function ChatColumn({ title, agentName, chat, attachments, labels, starters, empty, onSend, actions }: ChatColumnProps) {
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)
  const items = useMemo(() => groupTranscript(chat.messages, chat.status), [chat.messages, chat.status])
  const live = isLive(chat.status)

  const dropHandlers = {
    onDragEnter(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth.current += 1
      setDragging(true)
    },
    onDragOver(event: DragEvent) {
      if (hasFiles(event)) event.preventDefault()
    },
    onDragLeave(event: DragEvent) {
      if (!hasFiles(event)) return
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setDragging(false)
    },
    onDrop(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth.current = 0
      setDragging(false)
      attachments.add(Array.from(event.dataTransfer.files))
    },
  }

  return (
    <section className="cb-chat" aria-label="Chat" {...dropHandlers}>
      <header className="cb-bar cb-chat-bar">
        <FileText className="cb-bar-icon" aria-hidden />
        <h1 className="cb-bar-title">{title}</h1>
        {actions}
      </header>
      <TranscriptView
        items={items}
        status={chat.status}
        agentName={agentName}
        labels={labels}
        empty={<EmptyState starters={empty ? starters : []} onStart={(text) => void onSend(text, [])} />}
      />
      <div className="cb-chat-foot">
        <ChatBanner status={chat.status} error={chat.error} />
        <Composer
          attachments={attachments}
          live={live}
          placeholder={empty ? "Describe the document you want…" : "Ask for a change…"}
          onSend={onSend}
          onStop={() => void chat.stop()}
        />
      </div>
      <div className="cb-drop" data-active={dragging ? "" : undefined} aria-hidden>
        <span className="cb-drop-card">
          <ImageUp aria-hidden />
          Drop images or PDFs to attach
        </span>
      </div>
    </section>
  )
}
