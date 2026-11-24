"use client"

import { ArrowUp, FileText, Paperclip, Square, X } from "lucide-react"
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { ATTACHMENT_ACCEPT, type Attachments } from "./attachments"

const MAX_TEXTAREA_PX = 220

interface ComposerProps {
  attachments: Attachments
  /** The agent is working: the send button becomes stop. The draft stays typeable. */
  live: boolean
  placeholder: string
  onSend(text: string, fileIds: string[]): Promise<void>
  onStop(): void
}

/**
 * The composer: an auto-growing textarea, attachments by button (and by drop on the chat), and one
 * ink square that morphs between send and stop. Enter sends, Shift+Enter adds a line. A send that
 * fails puts the draft back.
 */
export function Composer({ attachments, live, placeholder, onSend, onStop }: ComposerProps) {
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const { staged, notice, busy, fileIds } = attachments

  useLayoutEffect(() => {
    const el = textarea.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`
  }, [draft])

  const canSend = !live && !sending && !busy && (draft.trim() !== "" || fileIds.length > 0)

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (live) {
      onStop()
      return
    }
    if (!canSend) return
    const text = draft.trim()
    const before = staged
    setSending(true)
    setDraft("")
    attachments.clear()
    try {
      await onSend(text, fileIds)
    } catch {
      setDraft(text)
      attachments.restore(before)
    } finally {
      setSending(false)
      textarea.current?.focus()
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!live) void submit()
  }

  return (
    <form className="cb-composer" onSubmit={submit}>
      {staged.length > 0 && (
        <ul className="cb-composer-files" aria-label="Attached files">
          {staged.map((item) => (
            <li key={item.key} className="cb-staged" data-status={item.status}>
              {item.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local object URL preview
                <img src={item.previewUrl} alt="" />
              ) : (
                <span className="cb-staged-doc" aria-hidden>
                  <FileText strokeWidth={1.5} />
                </span>
              )}
              <span className="cb-staged-name">
                {item.name}
                {item.status === "failed" && <span className="cb-staged-failed">Upload failed</span>}
              </span>
              <button
                type="button"
                className="cb-staged-remove"
                aria-label={`Remove ${item.name}`}
                onClick={() => attachments.remove(item.key)}
              >
                <X aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="cb-visually-hidden" htmlFor={inputId}>
        Message
      </label>
      <textarea
        id={inputId}
        ref={textarea}
        className="cb-composer-input"
        rows={1}
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files)
          if (files.length) {
            event.preventDefault()
            attachments.add(files)
          }
        }}
      />
      {notice && <p className="cb-composer-notice">{notice}</p>}
      <div className="cb-composer-bar">
        <button
          type="button"
          className="cb-icon-button"
          aria-label="Attach images or PDFs"
          title="Attach images or PDFs"
          onClick={() => picker.current?.click()}
        >
          <Paperclip aria-hidden />
        </button>
        <input
          ref={picker}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          multiple
          hidden
          onChange={(event) => {
            attachments.add(Array.from(event.target.files ?? []))
            event.target.value = ""
          }}
        />
        <span className="cb-composer-hint" aria-hidden>
          {live ? "The agent is working" : "Enter to send"}
        </span>
        <button
          type="submit"
          className="cb-send"
          data-mode={live ? "stop" : "send"}
          disabled={!live && !canSend}
          aria-label={live ? "Stop the agent" : "Send"}
        >
          <ArrowUp className="cb-send-arrow" aria-hidden strokeWidth={2.25} />
          <Square className="cb-send-stop" aria-hidden />
        </button>
      </div>
    </form>
  )
}
