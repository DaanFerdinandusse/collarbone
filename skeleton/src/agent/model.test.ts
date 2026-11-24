import { randomBytes } from "node:crypto"

import { describe, expect, it } from "vitest"

import { agentModelRef, agentProviderOptions, modelProblem } from "./model"

const key = randomBytes(32).toString("base64")

describe("agentModelRef", () => {
  it("defaults to the Anthropic provider and its default model", () => {
    expect(agentModelRef({})).toBe("anthropic/claude-opus-5-5")
    expect(agentModelRef({ AGENT_MODEL: "claude-sonnet-5-5" })).toBe("anthropic/claude-sonnet-5-5")
  })

  it("follows AGENT_PROVIDER, with that provider's default model", () => {
    expect(agentModelRef({ AGENT_PROVIDER: "codex" })).toBe("codex/gpt-6-luna")
    expect(agentModelRef({ AGENT_PROVIDER: " OpenAI ", AGENT_MODEL: "gpt-6-sol" })).toBe("openai/gpt-6-sol")
  })

  it("lets a mock script win over any provider", () => {
    expect(agentModelRef({ AGENT_PROVIDER: "codex", AGENT_MODEL: "mock:smoke" })).toBe("mock:smoke")
  })
})

describe("modelProblem", () => {
  it("names the missing key of each provider", () => {
    expect(modelProblem({})).toMatch(/ANTHROPIC_API_KEY/)
    expect(modelProblem({ ANTHROPIC_API_KEY: "k" })).toBeNull()
    expect(modelProblem({ AGENT_PROVIDER: "openai" })).toMatch(/OPENAI_API_KEY/)
    expect(modelProblem({ AGENT_PROVIDER: "openai", OPENAI_API_KEY: "k" })).toBeNull()
  })

  it("asks for a usable CODEX_TOKEN_KEY with the codex provider", () => {
    expect(modelProblem({ AGENT_PROVIDER: "codex" })).toMatch(/CODEX_TOKEN_KEY.*codex:connect/)
    expect(modelProblem({ AGENT_PROVIDER: "codex", CODEX_TOKEN_KEY: "too-short" })).toMatch(/32 bytes/)
    expect(modelProblem({ AGENT_PROVIDER: "codex", CODEX_TOKEN_KEY: key })).toBeNull()
  })

  it("rejects an unknown provider by name", () => {
    expect(modelProblem({ AGENT_PROVIDER: "gemini" })).toMatch(/"gemini".*anthropic, openai, codex/)
  })
})

describe("agentProviderOptions", () => {
  it("always carries the document id for the mock", () => {
    expect(agentProviderOptions("anthropic/claude-opus-5-5", { docId: "d1", chatId: "c1" })).toEqual({ collarbone: { docId: "d1" } })
  })

  it("makes OpenAI calls stateless and keys the prompt cache by chat", () => {
    for (const ref of ["codex/gpt-6-luna", "openai/gpt-6-luna"]) {
      const { openai } = agentProviderOptions(ref, { docId: "d1", chatId: "c1" })
      expect(openai).toMatchObject({ store: false, include: ["reasoning.encrypted_content"], promptCacheKey: "c1" })
    }
  })
})
