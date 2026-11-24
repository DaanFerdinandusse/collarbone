"use client"

import { FileText } from "lucide-react"
import { AgentMark } from "../mark"
import { StreamReveal } from "../stream-reveal"
import { Prose } from "./prose"
import { describeTool, type LabelContext } from "./tool-labels"
import { ToolRow } from "./tool-row"
import type { AgentPart, Attachment } from "./transcript"
import { useTypewriter } from "./use-typewriter"

export function AttachmentTile({ attachment }: { attachment: Attachment }) {
  const isImage = attachment.mediaType.startsWith("image/") || attachment.mediaType === "image"
  if (isImage) {
    return (
      <a className="cb-tile cb-tile-image" href={attachment.url} target="_blank" rel="noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element -- user files, any origin, sized by CSS */}
        <img src={attachment.url} alt={attachment.name} draggable={false} />
      </a>
    )
  }
  return (
    <a className="cb-tile cb-tile-file" href={attachment.url} target="_blank" rel="noreferrer">
      <span className="cb-tile-page" aria-hidden>
        <FileText strokeWidth={1.5} />
      </span>
      <span className="cb-tile-text">
        <span className="cb-tile-name">{attachment.name}</span>
        <span className="cb-tile-meta">{attachment.mediaType === "application/pdf" ? "PDF" : "File"}</span>
      </span>
    </a>
  )
}

/** The person's message: a right-aligned clay block with its attachments inside. */
export function UserMessage({ text, attachments, instant }: { text: string; attachments: Attachment[]; instant?: boolean }) {
  return (
    <div className="cb-user" data-instant={instant ? "" : undefined}>
      <div className="cb-user-block">
        {attachments.length > 0 && (
          <div className="cb-user-files">
            {attachments.map((attachment) => (
              <AttachmentTile key={attachment.url} attachment={attachment} />
            ))}
          </div>
        )}
        {text && <p className="cb-user-text">{text}</p>}
      </div>
    </div>
  )
}

function AgentText({ text }: { text: string }) {
  return <Prose text={useTypewriter(text)} />
}

interface AgentMessageProps {
  name: string
  parts: AgentPart[]
  labels: LabelContext
  /** History rendered on load: no entrance choreography. */
  instant: boolean
}

/** The agent's turn: no bubble; the identity row once, then prose and steps in the order they happened. */
export function AgentMessage({ name, parts, labels, instant }: AgentMessageProps) {
  return (
    <div className="cb-agent" data-instant={instant ? "" : undefined}>
      <div className="cb-agent-id">
        <AgentMark />
        <span className="cb-agent-name">{name}</span>
      </div>
      {parts.map((part) =>
        part.kind === "text" ? (
          <AgentText key={part.key} text={part.text} />
        ) : (
          <ToolRow key={part.key} description={describeTool(part.call, labels)} instant={instant} />
        ),
      )}
    </div>
  )
}

/**
 * The quiet "working" line at the transcript's tail. Always mounted; it opens after a short delay so a
 * brief pause between steps never flashes it.
 */
export function WorkingIndicator({ active }: { active: boolean }) {
  return (
    <StreamReveal open={active} delayed gapRem={1.5}>
      <div className="cb-working" role="status">
        <span className="cb-working-dots" aria-hidden>
          <span />
          <span />
          <span />
        </span>
        <span className="cb-working-text">{active ? "Working" : ""}</span>
      </div>
    </StreamReveal>
  )
}
