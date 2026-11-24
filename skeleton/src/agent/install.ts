import type { AppConfig } from "../blocks/define-app"
import { resolveLanguageModel } from "./model"
import { setRuntime } from "./runtime-global"
import { stores } from "./server-context"

/**
 * Called once per server process from the app's instrumentation.ts. Stores the app and the model
 * registry on globalThis, so "use step" code (tool steps, the model step) can reach them without
 * the workflow importing the app.
 */
export function installCollarbone(app: AppConfig): void {
  const loadDoc = async (docId: string) => (await stores()).docs.getDoc(docId)
  setRuntime({
    app,
    loadDoc,
    languageModel: (ref) => resolveLanguageModel(ref, { loadDoc }),
    async loadFile(fileId) {
      const file = await (await stores()).chats.getFile(fileId)
      return file ? { mediaType: file.mediaType, bytes: file.bytes } : null
    },
  })
}
