// Which model a turn uses. Read in steps and routes only (the workflow sandbox has no env).
//
//   AGENT_MODEL unset          -> anthropic/claude-opus-5-5 (needs ANTHROPIC_API_KEY)
//   AGENT_MODEL=<model id>     -> anthropic/<model id>
//   AGENT_MODEL=mock:<script>  -> the scripted model from @collarbone/skeleton/testing (no key)

import { createAnthropic } from "@ai-sdk/anthropic"
import type { LanguageModelV4 } from "@ai-sdk/provider"

import type { Doc } from "../doc/types"
import { createMockModel, mockScript, mockScriptNames } from "../testing/mock-model"

export const DEFAULT_MODEL = "claude-opus-5-5"
const MOCK = "mock:"

type Env = Record<string, string | undefined>

export function agentModelRef(env: Env = process.env): string {
  const model = env.AGENT_MODEL?.trim() || DEFAULT_MODEL
  return model.startsWith(MOCK) ? model : `anthropic/${model}`
}

/** Why no turn can run with this configuration, in words for the person; null when it can. */
export function modelProblem(env: Env = process.env): string | null {
  const ref = agentModelRef(env)
  if (ref.startsWith(MOCK)) {
    const name = ref.slice(MOCK.length)
    if (mockScript(name)) return null
    const known = mockScriptNames()
    return `The mock script "${name}" is not registered${known.length ? ` (known: ${known.join(", ")})` : ""}. Import it in instrumentation.ts.`
  }
  if (!env.ANTHROPIC_API_KEY?.trim()) {
    return "No model is configured. Set ANTHROPIC_API_KEY, or AGENT_MODEL=mock:<script> to use a scripted model."
  }
  return null
}

/** The real model behind a reference; runs inside the model step. */
export function resolveLanguageModel(ref: string, { loadDoc }: { loadDoc: (docId: string) => Promise<Doc | null> }): LanguageModelV4 {
  if (ref.startsWith(MOCK)) {
    const script = mockScript(ref.slice(MOCK.length))
    if (!script) throw new Error(modelProblem({ AGENT_MODEL: ref }) ?? `Unknown mock script ${ref}.`)
    return createMockModel(script, { loadDoc })
  }
  const [provider, ...rest] = ref.split("/")
  if (provider !== "anthropic") throw new Error(`Unknown model provider "${provider}".`)
  // Read at call time, so the key is never part of a durable step payload.
  if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new Error(modelProblem() ?? "ANTHROPIC_API_KEY is not set.")
  return createAnthropic().languageModel(rest.join("/"))
}

/** Provider options for every model call of a turn. `collarbone.docId` lets the mock read the document. */
export function agentProviderOptions(docId: string): Record<string, Record<string, string>> {
  return { collarbone: { docId } }
}
