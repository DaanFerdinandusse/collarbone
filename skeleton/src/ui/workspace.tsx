"use client"

import { FileText } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { AppConfig } from "../blocks/define-app"
import { useChatSession, useDocumentSession } from "@collarbone/skeleton/client"
import type { ChatSession, DocumentSession } from "../client/types"
import { documentTitle } from "../doc/outline"
import { DocumentEditor } from "../editor"
import { postFile, useAttachments, type UploadFile } from "./chat/attachments"
import { ChatColumn } from "./chat/chat-column"
import type { LabelContext } from "./chat/tool-labels"
import { DockedArtifact, OverlayArtifact } from "./dock/artifact-dock"
import type { DocView } from "./dock/dock-parts"
import { PdfView } from "./dock/pdf-view"
import { useDockWidth, useNarrow, useOverlayPresence } from "./dock/use-dock"
import type { WorkspaceSnapshot } from "./types"

export interface WorkspaceSessions {
  chat: ChatSession
  doc: DocumentSession
}

export interface WorkspaceProps {
  app: AppConfig
  snapshot: WorkspaceSnapshot
  /** Injected sessions (tests and the design lab). Without them the workspace connects for real. */
  sessions?: WorkspaceSessions
  /** How attachments are uploaded; defaults to POST /api/files. */
  upload?: UploadFile
}

/**
 * The two-pane page: chat on the left, the document dock on the right with the Desktop / Mobile /
 * PDF switch. Below 1024px the chat fills the screen and the document opens as an overlay.
 */
export function Workspace({ sessions, ...props }: WorkspaceProps) {
  return sessions ? <WorkspaceView {...props} sessions={sessions} /> : <ConnectedWorkspace {...props} />
}

function ConnectedWorkspace(props: Omit<WorkspaceProps, "sessions">) {
  const { app, snapshot } = props
  const chat = useChatSession({
    chatId: snapshot.chatId,
    initialMessages: snapshot.messages,
    resume: snapshot.activeRunId !== null,
  })
  const doc = useDocumentSession({ initialDoc: snapshot.doc, registry: app.registry, chat })
  return <WorkspaceView {...props} sessions={{ chat, doc }} />
}

/** Photos that failed while the connection was down load again when it returns. */
function useImageRetryOnline(): void {
  useEffect(() => {
    const retry = () => {
      for (const img of document.querySelectorAll<HTMLImageElement>(".cb-doc img")) {
        if (!img.complete || img.naturalWidth > 0 || !img.currentSrc) continue
        const src = img.src
        img.src = ""
        img.src = src
      }
    }
    window.addEventListener("online", retry)
    return () => window.removeEventListener("online", retry)
  }, [])
}

function WorkspaceView({ app, snapshot, sessions, upload = postFile }: WorkspaceProps & { sessions: WorkspaceSessions }) {
  const { chat, doc } = sessions
  useImageRetryOnline()
  const row = useRef<HTMLDivElement>(null)
  const narrow = useNarrow()
  const size = useDockWidth(row)
  const [view, setView] = useState<DocView>("desktop")
  const [collapsed, setCollapsed] = useState(false)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const overlay = useOverlayPresence(narrow && overlayOpen)
  const attachments = useAttachments(upload, snapshot.chatId)

  // The agent starting to write opens a collapsed dock once per write, never on its own otherwise.
  const writingCall = doc.ghosts[0]?.toolCallId ?? null
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  if (writingCall && writingCall !== openedFor) {
    setOpenedFor(writingCall)
    if (collapsed) setCollapsed(false)
  }
  const writing = doc.ghosts.length > 0 || doc.lockedIds.size > 0

  // Blocks seen in this tab, so a row can still name a block the agent has since removed.
  const [seenBlocks] = useState(() => new Map<string, { type: string; data: unknown }>())
  const labels = useMemo<LabelContext>(() => {
    for (const block of doc.doc.blocks) seenBlocks.set(block.id, block)
    return {
      titleOf: (type) => app.registry.entry(type)?.title ?? type,
      blockOf: (id) => doc.doc.blocks.find((block) => block.id === id) ?? seenBlocks.get(id),
    }
  }, [app.registry, doc.doc.blocks, seenBlocks])

  const send = useCallback(
    async (text: string, fileIds: string[]) => {
      await doc.flush()
      await chat.send(fileIds.length ? { text, fileIds } : { text })
    },
    [chat, doc],
  )

  const title = documentTitle(doc.doc) || "Untitled document"
  const empty = doc.doc.blocks.length === 0 && chat.messages.length === 0
  const closeOverlay = useCallback(() => setOverlayOpen(false), [])

  const blank = doc.doc.blocks.length === 0 && doc.ghosts.length === 0
  const body = (
    <>
      {blank && view !== "pdf" && (
        <div className="cb-doc-empty" aria-hidden>
          <p className="cb-label">Empty document</p>
          <p className="cb-doc-empty-title">The document appears here as the agent writes it.</p>
        </div>
      )}
      <div className="cb-doc-stage" data-view={view === "pdf" ? undefined : view} hidden={view === "pdf"}>
        <div className="cb-doc-frame" data-view={view === "mobile" ? "mobile" : "desktop"}>
          <div className="cb-doc-sheet doc-scope">
            <DocumentEditor session={doc} registry={app.registry} view={view === "mobile" ? "mobile" : "desktop"} />
          </div>
        </div>
      </div>
      {view === "pdf" && <PdfView docId={doc.doc.id} seq={doc.doc.seq} title={title} />}
    </>
  )

  const dockProps = {
    title,
    saveState: doc.saveState,
    view,
    onView: setView,
    readHref: `/d/${encodeURIComponent(doc.doc.id)}`,
    writing,
  }

  return (
    <div className="cb-workspace" ref={row} data-narrow={narrow ? "" : undefined}>
      <ChatColumn
        title={title}
        agentName={app.name}
        chat={chat}
        attachments={attachments}
        labels={labels}
        starters={app.agent.starters ?? []}
        empty={empty}
        onSend={send}
        actions={
          narrow ? (
            <button type="button" className="cb-doc-button" onClick={() => setOverlayOpen(true)} data-writing={writing ? "" : undefined}>
              <FileText aria-hidden />
              {writing ? "Writing" : "Document"}
            </button>
          ) : null
        }
      />
      {!narrow && (
        <DockedArtifact {...dockProps} collapsed={collapsed} onCollapsedChange={setCollapsed} size={size}>
          {body}
        </DockedArtifact>
      )}
      {narrow && overlay.mounted && (
        <OverlayArtifact {...dockProps} closing={overlay.closing} onClose={closeOverlay}>
          {body}
        </OverlayArtifact>
      )}
    </div>
  )
}
