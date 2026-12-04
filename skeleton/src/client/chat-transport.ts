// WorkflowChatTransport bound to one chat, with run binding and listener response handling.

import { WorkflowChatTransport } from "@ai-sdk/workflow/client"
import type { ChatTransport, UIMessage } from "ai"

/** The run a reconnect was reading; matches RUN_HEADER in agent/routes.ts. */
const RUN_HEADER = "x-chat-run-id"

/**
 * The run id in the transport's default reconnect URL (`<api>/<runId>/stream`, used when a prompt
 * stream dropped mid-turn), or undefined when it names the chat instead (a resume we started).
 */
export function runIdFromReconnectApi(api: string, chatId: string): string | undefined {
  const match = /\/messages\/([^/?]+)\/stream/.exec(api)
  const id = match?.[1] ? decodeURIComponent(match[1]) : undefined
  return id && id !== chatId && id !== "none" && id !== "idle" ? id : undefined
}

/**
 * Wraps fetch for the transport: remembers the run a prompt response streams (x-workflow-run-id),
 * and turns the listener's 204 (idle) and 205 (the chat moved on to another run) into a bare
 * finish, because the transport throws on an empty body. The session re-reads the chat afterwards.
 */
export function sessionFetch(onRun: (runId: string | undefined) => void, base: typeof fetch = fetch): typeof fetch {
  const bindPrompt = (response: Response) => {
    const id = response.headers.get("x-workflow-run-id")
    onRun(id && id !== "none" ? id : undefined)
  }
  return async (input, init) => {
    const response = await base(input, init)
    switch (response.status) {
      case 205:
        if (init?.method === "POST") bindPrompt(response)
        onRun(undefined)
        return finishedResponse()
      case 204:
        // A successful POST used to update the binding before converting its empty body.
        if (init?.method === "POST") bindPrompt(response)
        return finishedResponse()
      default:
        if (init?.method === "POST" && response.ok) bindPrompt(response)
        return response
    }
  }
}

function finishedResponse(): Response {
  const headers = new Headers({ "content-type": "text/event-stream" })
  headers.set("x-workflow-run-id", "idle")
  return new Response(`data: ${JSON.stringify({ type: "finish" })}\n\n`, { headers })
}

export interface ChatTransportHandle {
  transport: ChatTransport<UIMessage>
  /** Which run this tab reads: set by a prompt response or a refresh, cleared by a reset. */
  bindRun(runId: string | undefined): void
}

export function createChatTransport(chatId: string, initialRunId: string | undefined): ChatTransportHandle {
  let readingRunId = initialRunId
  const bindRun = (runId: string | undefined) => {
    readingRunId = runId
  }
  const workflow = new WorkflowChatTransport<UIMessage>({
    api: `/api/chats/${encodeURIComponent(chatId)}/messages`,
    fetch: sessionFetch(bindRun),
    maxConsecutiveErrors: 5,
    // Only the new message goes up; the server holds the history. The turn id is minted per send
    // and is the server's idempotency key.
    prepareSendMessagesRequest: ({ messages, api, body }) => ({
      api,
      body: { message: messages.at(-1), turnId: crypto.randomUUID(), ...(body?.fileIds ? { fileIds: body.fileIds } : {}) },
    }),
    // The transport appends ?startIndex=<chunks received> itself, so the binding is a header.
    prepareReconnectToStreamRequest: ({ api }) => {
      const runId = runIdFromReconnectApi(api, chatId) ?? readingRunId
      return { api: `/api/chats/${encodeURIComponent(chatId)}/stream`, ...(runId ? { headers: { [RUN_HEADER]: runId } } : {}) }
    },
  })
  // Every resume we start replays the turn from chunk 0, so useChat must rebuild the in-flight
  // message from the first `start` instead of appending to what it already shows.
  const transport: ChatTransport<UIMessage> = {
    resumeStreamIsReplay: true,
    sendMessages: (options) => workflow.sendMessages(options),
    reconnectToStream: (options) => workflow.reconnectToStream(options),
  }
  return { transport, bindRun }
}

/** The person-facing text of a route error (the transport puts the response body in the message). */
export function describeChatError(error: Error | undefined | null): string | null {
  if (!error) return null
  const match = /\{[^{}]*"message"\s*:\s*"((?:[^"\\]|\\.)*)"[^{}]*\}/.exec(error.message)
  if (match) {
    try {
      return JSON.parse(`"${match[1]}"`) as string
    } catch {
      return match[1]
    }
  }
  if (/fetch|network|reconnect/i.test(error.message)) return "The connection dropped. Reconnecting when it is back."
  return error.message || "Something went wrong."
}
