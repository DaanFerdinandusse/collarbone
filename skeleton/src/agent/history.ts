// Pure functions for keeping the model's context small.
//
// budgetHistory: the history a turn starts from has a total budget. Over budget, the oldest tool
//   outputs become short stubs first (the call and its result stay paired), then the oldest whole
//   exchanges go (the cut lands right before a user message). The last user message always stays.
// trimHistory: inside a turn (prepareStep), large tool outputs older than the last few steps become
//   stubs, so a long tool loop does not resend every document read.

import type { LanguageModelV4Prompt } from "@ai-sdk/provider"
import type { ModelMessage } from "ai"

export const HISTORY_TOKEN_BUDGET = 24_000
export const KEEP_FULL_OUTPUT_STEPS = 3
export const LARGE_OUTPUT_CHARS = 2_000
export const OMITTED_OUTPUT_NOTE = "Older result omitted to keep the chat short. Call the tool again if you need it."

/** Rough size: 4 characters a token is close enough for a budget. */
export function estimateTokens(value: unknown): number {
  try {
    return Math.ceil((JSON.stringify(value)?.length ?? 0) / 4)
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

type ToolMessage = Extract<ModelMessage, { role: "tool" }>

function shortenToolResult(message: ToolMessage): ToolMessage {
  const content = message.content.map((part) => {
    if (part.type !== "tool-result") return part
    const output = part.output
    if (output.type === "text" && output.value === OMITTED_OUTPUT_NOTE) return part
    return { ...part, output: { type: "text" as const, value: OMITTED_OUTPUT_NOTE } }
  })
  return content.some((part, index) => part !== message.content[index]) ? { ...message, content } : message
}

export function budgetHistory(messages: ModelMessage[], maxTokens = HISTORY_TOKEN_BUDGET): ModelMessage[] {
  const sizes = messages.map(estimateTokens)
  let total = sizes.reduce((sum, n) => sum + n, 0)
  if (total <= maxTokens) return messages

  const out = [...messages]
  for (let i = 0; i < out.length && total > maxTokens; i++) {
    const message = out[i]
    if (message.role !== "tool") continue
    const stub = shortenToolResult(message)
    if (stub === message) continue
    const size = estimateTokens(stub)
    total -= sizes[i] - size
    sizes[i] = size
    out[i] = stub
  }
  if (total <= maxTokens) return out

  const lastUser = out.findLastIndex((m) => m.role === "user")
  let cut = 0
  for (let i = 1; i <= lastUser && total > maxTokens; i++) {
    if (out[i].role !== "user") continue
    for (let j = cut; j < i; j++) total -= sizes[j]
    cut = i
  }
  return out.slice(cut)
}

type PromptMessage = LanguageModelV4Prompt[number]

export function trimHistory(
  prompt: LanguageModelV4Prompt,
  { keepFullSteps = KEEP_FULL_OUTPUT_STEPS, largeChars = LARGE_OUTPUT_CHARS } = {},
): LanguageModelV4Prompt {
  let seen = 0
  let protectFrom = 0
  for (let i = prompt.length - 1; i >= 0; i--) {
    if (prompt[i].role === "assistant" && ++seen === keepFullSteps) {
      protectFrom = i
      break
    }
  }
  if (seen < keepFullSteps) return prompt
  return prompt.map((message, index): PromptMessage => {
    if (message.role !== "tool" || index >= protectFrom) return message
    return {
      ...message,
      content: message.content.map((part) =>
        part.type === "tool-result" && estimateTokens(part.output) * 4 > largeChars
          ? { ...part, output: { type: "text" as const, value: OMITTED_OUTPUT_NOTE } }
          : part,
      ),
    }
  })
}
