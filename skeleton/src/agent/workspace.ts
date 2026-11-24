// createWorkspaceApi (docs/architecture.md section 13): the routes plus the loaders the app's
// server components call. A workspace is one document and its one chat.

import type { AppConfig } from "../blocks/define-app"
import { documentTitle } from "../doc/outline"
import type { WorkspaceSnapshot, WorkspaceSummary } from "../ui/types"
import { healChat } from "./heal"
import { installCollarbone } from "./install"
import { createWorkspaceIn, routes } from "./routes"
import { isInstalled } from "./runtime-global"
import { stores } from "./server-context"

export type { WorkspaceSnapshot, WorkspaceSummary }

export interface WorkspaceApi {
  routes: typeof routes
  listWorkspaces(): Promise<WorkspaceSummary[]>
  createWorkspace(input?: { title?: string }): Promise<{ docId: string; chatId: string }>
  loadWorkspace(docId: string): Promise<WorkspaceSnapshot | null>
}

/**
 * Routes and steps reach the app through the installed runtime (instrumentation.ts), so the
 * workflow never imports it. A process that skipped instrumentation (a script) is installed here.
 */
export function createWorkspaceApi(app: AppConfig): WorkspaceApi {
  if (!isInstalled()) installCollarbone(app)
  return {
    routes,

    async listWorkspaces() {
      const { docs } = await stores()
      // An untitled document is listed by its content's title (the cover, the first heading).
      return Promise.all(
        (await docs.listDocs()).map(async (doc) => {
          const full = doc.title.trim() ? null : await docs.getDoc(doc.id)
          return { docId: doc.id, title: full ? documentTitle(full) : doc.title, updatedAt: doc.updatedAt }
        }),
      )
    },

    async createWorkspace(input = {}) {
      return createWorkspaceIn(await stores(), input.title)
    },

    async loadWorkspace(docId) {
      const { docs, chats } = await stores()
      const doc = await docs.getDoc(docId)
      if (!doc) return null
      // A document made elsewhere (a seed, a test) gets its chat on first open.
      const row = (await chats.getChatByDoc(docId)) ?? (await chats.createChat({ docId }))
      const chat = await healChat(chats, row)
      return { doc, chatId: chat.id, messages: chat.messages, activeRunId: chat.activeRunId }
    },
  }
}
