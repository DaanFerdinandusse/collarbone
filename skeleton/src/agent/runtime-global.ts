// What installCollarbone (instrumentation.ts) leaves on globalThis for code that cannot import the
// app: the model handle and the mock model resolve through it inside the model step, and every
// "use step" function reaches the app's block registry through it. Next compiles instrumentation,
// routes and the workflow step bundle separately, so module state is not shared; globalThis is.
//
// Must stay importable in the workflow sandbox: type imports only.

import type { LanguageModelV4 } from "@ai-sdk/provider"

import type { AppConfig } from "../blocks/define-app"
import type { Doc } from "../doc/types"

export interface CollarboneRuntime {
  app: AppConfig
  /** Resolves a model reference ("anthropic/claude-opus-5-5" or "mock:<script>") to a model. */
  languageModel(ref: string): LanguageModelV4
  /** The document as it is now (the mock model computes tool input from its outline). */
  loadDoc(docId: string): Promise<Doc | null>
  /** An attachment's bytes, for the model step. */
  loadFile(fileId: string): Promise<{ mediaType: string; bytes: Uint8Array } | null>
}

const KEY = Symbol.for("collarbone.runtime")
type Holder = { [KEY]?: CollarboneRuntime }

export function setRuntime(runtime: CollarboneRuntime): void {
  ;(globalThis as Holder)[KEY] = runtime
}

export function isInstalled(): boolean {
  return (globalThis as Holder)[KEY] !== undefined
}

export function installedRuntime(): CollarboneRuntime {
  const runtime = (globalThis as Holder)[KEY]
  if (!runtime) {
    throw new Error(
      "Collarbone is not installed in this server process. The app's instrumentation.ts must call installCollarbone(app).",
    )
  }
  return runtime
}
