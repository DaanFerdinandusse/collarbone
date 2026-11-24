import type { ChatMessage } from "../client/types"
import type { Doc } from "../doc"

/** What the workspace page loads on the server (contract section 13, createWorkspaceApi.loadWorkspace). */
export interface WorkspaceSnapshot {
  doc: Doc
  chatId: string
  messages: ChatMessage[]
  activeRunId: string | null
}

/** One row of the home page's recent documents (createWorkspaceApi.listWorkspaces). */
export interface WorkspaceSummary {
  docId: string
  title: string
  updatedAt: Date | string
}
