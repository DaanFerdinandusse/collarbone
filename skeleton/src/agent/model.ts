// Which model a turn uses. Read in steps and routes only (the workflow sandbox has no env).
//
//   AGENT_MODEL=mock:<script>   -> the scripted model from @collarbone/skeleton/testing (no key)
//   AGENT_PROVIDER=anthropic    -> anthropic/<AGENT_MODEL or claude-opus-5-5>, needs ANTHROPIC_API_KEY
//     (the default)
//   AGENT_PROVIDER=openai       -> openai/<AGENT_MODEL or gpt-6-luna>, needs OPENAI_API_KEY
//   AGENT_PROVIDER=codex        -> codex/<AGENT_MODEL or gpt-6-luna>: a ChatGPT subscription through
//     the Codex CLI's sign-in. `pnpm codex:connect` sets it up; see ./codex/token-store.ts.

import { createAnthropic } from "@ai-sdk/anthropic"
import { createOpenAI } from "@ai-sdk/openai"
import type { JSONObject, LanguageModelV4 } from "@ai-sdk/provider"

import type { Doc } from "../doc/types"
import { createMockModel, mockScript, mockScriptNames } from "../testing/mock-model"
import { parseTokenKey } from "./codex/crypto"
import { codexFetch } from "./codex/fetch"
import { codexTokenStore, readCodexAuthSource } from "./codex/token-store"
import { CODEX_BASE_URL } from "./codex/wire"

export const PROVIDERS = ["anthropic", "openai", "codex"] as const
export type AgentProvider = (typeof PROVIDERS)[number]

export const DEFAULT_MODELS: Record<AgentProvider, string> = {
  anthropic: "claude-opus-5-5",
  openai: "gpt-6-luna",
  codex: "gpt-6-luna",
}
/** The model of the default provider. */
export const DEFAULT_MODEL = DEFAULT_MODELS.anthropic
const MOCK = "mock:"

type Env = Record<string, string | undefined>

function isProvider(value: string): value is AgentProvider {
  return (PROVIDERS as readonly string[]).includes(value)
}

/** The provider named by AGENT_PROVIDER; an unknown name is reported by modelProblem. */
function providerOf(env: Env): AgentProvider | { unknown: string } {
  const name = env.AGENT_PROVIDER?.trim().toLowerCase() || "anthropic"
  return isProvider(name) ? name : { unknown: name }
}

export function agentModelRef(env: Env = process.env): string {
  const model = env.AGENT_MODEL?.trim()
  if (model?.startsWith(MOCK)) return model
  const provider = providerOf(env)
  const name = typeof provider === "string" ? provider : provider.unknown
  return `${name}/${model || (typeof provider === "string" ? DEFAULT_MODELS[provider] : "")}`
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
  const provider = providerOf(env)
  if (typeof provider !== "string") {
    return `AGENT_PROVIDER is "${provider.unknown}". Use one of: ${PROVIDERS.join(", ")}.`
  }
  if (provider === "anthropic" && !env.ANTHROPIC_API_KEY?.trim()) {
    return "No model is configured. Set ANTHROPIC_API_KEY, run `pnpm codex:connect` to use a ChatGPT subscription, or set AGENT_MODEL=mock:<script> to use a scripted model."
  }
  if (provider === "openai" && !env.OPENAI_API_KEY?.trim()) {
    return "AGENT_PROVIDER is openai, but OPENAI_API_KEY is not set."
  }
  if (provider === "codex") {
    try {
      parseTokenKey(env.CODEX_TOKEN_KEY)
    } catch (error) {
      return `AGENT_PROVIDER is codex, but ${error instanceof Error ? error.message : "CODEX_TOKEN_KEY is not usable"}. Run \`pnpm codex:connect\`.`
    }
  }
  return null
}

/**
 * modelProblem plus what needs the database: with the codex provider, whether a sign-in is stored
 * or can be read. Never refreshes a token and never calls the model.
 */
export async function modelProblemNow(env: Env = process.env): Promise<string | null> {
  const problem = modelProblem(env)
  if (problem || !agentModelRef(env).startsWith("codex/")) return problem
  try {
    if ((await (await codexTokenStore()).describe()).connected) return null
    if (await readCodexAuthSource(env)) return null
  } catch (error) {
    return `The ChatGPT sign-in could not be read: ${error instanceof Error ? error.message : String(error)}`
  }
  return "The ChatGPT subscription is not connected. Sign in with the Codex CLI, then run `pnpm codex:connect`."
}

/** The real model behind a reference; runs inside the model step. */
export function resolveLanguageModel(ref: string, { loadDoc }: { loadDoc: (docId: string) => Promise<Doc | null> }): LanguageModelV4 {
  if (ref.startsWith(MOCK)) {
    const script = mockScript(ref.slice(MOCK.length))
    if (!script) throw new Error(modelProblem({ AGENT_MODEL: ref }) ?? `Unknown mock script ${ref}.`)
    return createMockModel(script, { loadDoc })
  }
  const [provider, ...rest] = ref.split("/")
  const modelId = rest.join("/")
  // Keys are read at call time, so they are never part of a durable step payload.
  switch (provider) {
    case "anthropic":
      if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new Error(modelProblem() ?? "ANTHROPIC_API_KEY is not set.")
      return createAnthropic().languageModel(modelId)
    case "openai":
      if (!process.env.OPENAI_API_KEY?.trim()) throw new Error("OPENAI_API_KEY is not set.")
      return createOpenAI().responses(modelId)
    case "codex":
      // The credential is put on each request by codexFetch.
      return createOpenAI({ baseURL: CODEX_BASE_URL, apiKey: "unused", fetch: codexFetch }).responses(modelId)
    default:
      throw new Error(`Unknown model provider "${provider}".`)
  }
}

/**
 * Provider options for every model call of a turn. `collarbone.docId` lets the mock read the
 * document. The OpenAI options are what the subscription endpoint requires (stateless, reasoning
 * replayed as encrypted content); the chat id keys the prompt cache.
 */
export function agentProviderOptions(ref: string, { docId, chatId }: { docId: string; chatId: string }): Record<string, JSONObject> {
  const options: Record<string, JSONObject> = { collarbone: { docId } }
  if (ref.startsWith("codex/") || ref.startsWith("openai/")) {
    options.openai = {
      store: false,
      reasoningEffort: "low",
      reasoningSummary: "auto",
      include: ["reasoning.encrypted_content"],
      textVerbosity: "low",
      promptCacheKey: chatId,
    }
  }
  return options
}
