"use client"

// The chat session (docs/architecture.md section 13): useChat over WorkflowChatTransport, plus what
// useChat does not know:
//
//   - mount with `resume`: attach to the running turn from chunk 0;
//   - the tab becomes visible, the network comes back, or a stream fails while online: re-read the
//     chat (GET /api/chats/[chatId]), take the saved transcript, and attach again if a turn runs;
//   - a stream ends: re-read the chat so the transcript matches what was saved.
//
// A resume always replays the turn from UI chunk 0 into a transcript without the in-flight reply,
// so text never doubles, and every data-doc-op of the turn arrives again: subscribers must apply
// entries by seq (doc/replay and doc/client-sync do), which makes the replay harmless.

import { useChat } from "@ai-sdk/react"
import type { UIMessage } from "ai"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"

import type { Applied } from "../doc/types"
import { createChatTransport, describeChatError } from "./chat-transport"
import type { ChatMessage, ChatSession, ChatStatus } from "./types"

const STOP_GIVE_UP_MS = 20_000
const RETRY_MS = [1_000, 3_000, 8_000]

interface ChatSnapshotBody {
  status: "idle" | "running" | "failed"
  activeRunId: string | null
  lastError: string | null
  messages: UIMessage[]
}

function isSnapshot(value: unknown): value is ChatSnapshotBody {
  const body = value as Partial<ChatSnapshotBody> | null
  return typeof body === "object" && body !== null && Array.isArray(body.messages) && typeof body.status === "string"
}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange)
  window.addEventListener("offline", onChange)
  return () => {
    window.removeEventListener("online", onChange)
    window.removeEventListener("offline", onChange)
  }
}

/** A route answered with an error body (409, 503, ...): not a dropped connection, so no retry. */
const isRouteError = (error: Error | undefined) => error !== undefined && /"error"\s*:/.test(error.message)

export function useChatSession({
  chatId,
  initialMessages,
  resume,
}: {
  chatId: string
  initialMessages: ChatMessage[]
  resume: boolean
}): ChatSession {
  const listeners = useRef(new Set<(entry: Applied) => void>())
  const [handle] = useState(() => createChatTransport(chatId, undefined))
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true)
  const [reconnecting, setReconnecting] = useState(resume)
  const [attempt, setAttempt] = useState(0)
  const [serverError, setServerError] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const chat = useChat({
    id: chatId,
    messages: initialMessages,
    transport: handle.transport,
    experimental_throttle: 50,
    onData: (part) => {
      if (part.type !== "data-doc-op") return
      for (const listener of listeners.current) listener(part.data as Applied)
    },
  })
  const { status, setMessages, resumeStream, clearError } = chat
  const busy = status === "submitted" || status === "streaming"
  const busyRef = useRef(busy)
  // Bumped on every send, so a snapshot read that started before a send never overwrites it.
  const sendSeq = useRef(0)

  const attach = useCallback(
    async (runId: string) => {
      handle.bindRun(runId)
      setReconnecting(true)
      try {
        await resumeStream()
      } finally {
        setReconnecting(false)
      }
    },
    [handle, resumeStream],
  )

  /** Takes the saved transcript and attaches to the running turn, if any. False when unreachable. */
  const refresh = useCallback(async () => {
    const seq = sendSeq.current
    const response = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, { cache: "no-store" }).catch(() => undefined)
    if (!response?.ok) return false
    const body: unknown = await response.json().catch(() => null)
    if (!isSnapshot(body) || seq !== sendSeq.current || busyRef.current) return true
    setServerError(body.status === "failed" ? body.lastError : null)
    setMessages(body.messages)
    handle.bindRun(body.activeRunId ?? undefined)
    if (body.activeRunId) void attach(body.activeRunId)
    return true
  }, [attach, chatId, handle, setMessages])

  // Mount: attach to the turn the page found running. Through refresh, which binds the transport to the
  // chat's active run first: an unbound reconnect makes no request at all, so a reload mid-turn never
  // re-attached until the tab's visibility changed.
  const mounted = useRef(false)
  useEffect(() => {
    if (mounted.current) return
    mounted.current = true
    if (resume) queueMicrotask(() => void refresh().finally(() => setReconnecting(false)))
  }, [refresh, resume])

  // A stream ended (finish, stop, or a dropped connection): take the saved transcript.
  useEffect(() => {
    const wasBusy = busyRef.current
    busyRef.current = busy
    if (wasBusy && !busy && status !== "error") void refresh()
  }, [busy, refresh, status])

  // A stream that failed while the network is up (the transport's reconnects gave up): retry.
  const retrying = status === "error" && online && !isRouteError(chat.error) && attempt < RETRY_MS.length
  useEffect(() => {
    if (!retrying) return
    const timer = setTimeout(() => {
      setAttempt((n) => n + 1)
      clearError()
      void refresh()
    }, RETRY_MS[attempt])
    return () => clearTimeout(timer)
  }, [attempt, clearError, refresh, retrying])

  // The tab is visible again, or the network is back.
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState !== "visible" || busyRef.current || !navigator.onLine) return
      setAttempt(0)
      clearError()
      void refresh()
    }
    document.addEventListener("visibilitychange", wake)
    window.addEventListener("online", wake)
    return () => {
      document.removeEventListener("visibilitychange", wake)
      window.removeEventListener("online", wake)
    }
  }, [clearError, refresh])

  const send = useCallback(
    async ({ text, fileIds }: { text: string; fileIds?: string[] }) => {
      const trimmed = text.trim()
      if (!trimmed && !fileIds?.length) return
      if (busyRef.current) {
        setLocalError("A reply is still running. Wait for it to finish or stop it first.")
        return
      }
      sendSeq.current += 1
      setAttempt(0)
      setLocalError(null)
      setServerError(null)
      clearError()
      await chat.sendMessage({ text: trimmed }, fileIds?.length ? { body: { fileIds } } : undefined)
    },
    [chat, clearError],
  )

  const stop = useCallback(async () => {
    await fetch(`/api/chats/${encodeURIComponent(chatId)}/stop`, { method: "POST" }).catch(() => undefined)
    // The server ends the stream once the partial reply is saved. If it does not within the
    // window, drop the connection and read the saved state.
    setTimeout(() => {
      if (busyRef.current) void chat.stop().then(() => refresh())
    }, STOP_GIVE_UP_MS)
  }, [chat, chatId, refresh])

  const subscribeDocOps = useCallback((listener: (entry: Applied) => void) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])

  const sessionStatus: ChatStatus = !online
    ? "offline"
    : status === "streaming"
      ? "streaming"
      : reconnecting || retrying
        ? "reconnecting"
        : status === "submitted"
          ? "submitted"
          : status === "error" || serverError
            ? "error"
            : "idle"
  const error = localError ?? (status === "error" ? describeChatError(chat.error) : serverError)

  return useMemo(
    () => ({ messages: chat.messages, status: sessionStatus, error, send, stop, subscribeDocOps }),
    [chat.messages, error, send, sessionStatus, stop, subscribeDocOps],
  )
}
