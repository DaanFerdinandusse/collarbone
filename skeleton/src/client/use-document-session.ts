"use client"

// The document session (docs/architecture.md section 13): the document as the person sees it, the
// agent's ghosts and locks, and the person's edits on their way to the server. The engine is
// document-sync.ts; this hook connects it to the chat and to the page's lifecycle.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import type { Registry } from "../blocks/registry"
import type { Doc } from "../doc/types"
import { agentWork, committedCalls } from "./agent-work"
import { documentIO } from "./document-io"
import { createDocumentSync } from "./document-sync"
import type { ChatSession, DocumentSession } from "./types"

export function useDocumentSession({ initialDoc, registry, chat }: { initialDoc: Doc; registry: Registry; chat: ChatSession }): DocumentSession {
  const [sync] = useState(() => createDocumentSync(initialDoc, registry, documentIO(initialDoc.id)))
  const snapshot = useSyncExternalStore(sync.subscribe, sync.getSnapshot, sync.getSnapshot)
  const { subscribeDocOps, messages, status } = chat

  useEffect(() => () => sync.dispose(), [sync])

  // Every committed op of the agent's run, also when the stream is replayed after a reload.
  useEffect(() => subscribeDocOps((entry) => sync.receive([entry])), [subscribeDocOps, sync])

  // A turn started, ended or reconnected: read what the log holds beyond what has arrived.
  useEffect(() => {
    void sync.catchUp()
  }, [status, sync])

  useEffect(() => {
    const online = () => {
      sync.retry()
      void sync.catchUp()
    }
    const visibility = () => {
      if (document.visibilityState === "hidden") void sync.flush({ keepalive: true })
      else void sync.catchUp()
    }
    const leave = () => void sync.flush({ keepalive: true })
    window.addEventListener("online", online)
    document.addEventListener("visibilitychange", visibility)
    window.addEventListener("pagehide", leave)
    return () => {
      window.removeEventListener("online", online)
      document.removeEventListener("visibilitychange", visibility)
      window.removeEventListener("pagehide", leave)
    }
  }, [sync])

  const committed = useMemo(() => committedCalls(snapshot.opIds), [snapshot.opIds])
  const work = useMemo(
    () => agentWork(messages, registry, { status, committed, blocks: snapshot.sync.local }),
    [committed, messages, registry, snapshot.sync.local, status],
  )

  // The agent named a block the person has unsent edits in: send them now, so the person's version
  // reaches the server first and the agent's change comes back as a conflict (promise 8).
  const raced = [...work.lockedIds].some((id) => snapshot.dirty.has(id))
  useEffect(() => {
    if (raced) void sync.flush()
  }, [raced, sync])

  return useMemo<DocumentSession>(
    () => ({
      doc: snapshot.doc,
      ghosts: work.ghosts,
      lockedIds: work.lockedIds,
      dirtyIds: snapshot.dirty,
      saveState: snapshot.saveState,
      editLocal: sync.editLocal,
      flush: () => sync.flush(),
    }),
    [snapshot, sync, work],
  )
}
