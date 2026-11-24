import type { UIMessage } from "ai"
import type { Applied, BlockContent, BlockId, Doc } from "../doc"

/**
 * The seam between the agent runtime (chat session), the editor (document session) and the UI.
 * See docs/architecture.md, section 13. Change these only together with that section.
 */

/** A chat message as the UI renders it. The runtime may narrow the data and tool part types. */
export type ChatMessage = UIMessage

/** The errorText of a tool call that was still running when the person stopped the turn. */
export const STOPPED_TOOL_ERROR = "Stopped before this step finished."

export type ChatStatus = "idle" | "submitted" | "streaming" | "reconnecting" | "offline" | "error"

export interface ChatSession {
  /** UI messages; tool parts carry the partial input while it streams. */
  messages: ChatMessage[]
  status: ChatStatus
  error: string | null
  send(input: { text: string; fileIds?: string[] }): Promise<void>
  stop(): Promise<void>
  /** Every document operation the agent's run commits, also when the stream is replayed after a reload. */
  subscribeDocOps(listener: (entry: Applied) => void): () => void
}

/** A block the agent is still writing: lives only in the browser, never in the document. */
export interface Ghost {
  id: BlockId
  toolCallId: string
  index: number
  type: string
  /** The fields that have arrived so far. */
  data: unknown
  complete: boolean
  /** The block this ghost follows; null means the top of the document. */
  after: BlockId | null
}

export type SaveState = "saved" | "saving" | "offline" | "error"

export interface DocumentSession {
  /** The client's view: server state plus the person's unsent edits. */
  doc: Doc
  ghosts: Ghost[]
  lockedIds: ReadonlySet<BlockId>
  dirtyIds: ReadonlySet<BlockId>
  saveState: SaveState
  /** The editor reports the person's current blocks. */
  editLocal(blocks: BlockContent[]): void
  flush(): Promise<void>
}
