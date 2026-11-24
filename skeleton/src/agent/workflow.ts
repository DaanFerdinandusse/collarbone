// One agent turn. Started by the prompt route with ids only;
// everything else is read in the first step, so the run payload stays small and replay is
// deterministic. This module never imports the app config or a block file: the load step returns
// the system prompt and the tool input schemas as data, and every tool body is a step.
//
// The run's state that is not in a step result lives in plain variables here (the revisions the
// agent has seen, the changes already noted). Workflow replays the function from its event log, so
// they are rebuilt from the same step results after a retry or a function restart.
//
// The stream stays open (preventClose) until the reply is saved and the lock released, so a client
// that sees `finish` can reload and find the saved message.

import type { LanguageModelV4Prompt } from "@ai-sdk/provider"
import { WorkflowAgent } from "@ai-sdk/workflow"
import { isLoopFinished, isStepCount } from "ai"
import { getWorkflowMetadata, getWritable } from "workflow"

import type { SeenRevisions } from "../doc/seen"
import { trimHistory } from "./history"
import { stopHook, stopTokenFor } from "./hooks"
import { registryModel } from "./registry-model"
import {
  changesNoteStep,
  closeTurnStreamStep,
  documentToolStep,
  loadTurnStep,
  markFailedStep,
  markIdleStep,
  notifyTurnErrorStep,
  persistTurnStep,
  type NotedRevisions,
} from "./steps"
import type { ChatStreamPart } from "./stream"
import { buildDocTools } from "./tools"

export type TurnOutcome = { status: "completed" | "stopped" | "failed" | "superseded"; error?: string }

/** Model steps per turn; a long document is written 1 to 4 blocks per call. */
export const MAX_MODEL_STEPS = 40

// Hobby functions stop at 300 s, and each model call is one step (one function invocation).
const TIMEOUTS = { totalMs: 20 * 60_000, stepMs: 240_000, firstChunkMs: 120_000, chunkMs: 90_000 }
const MAX_OUTPUT_TOKENS = 16_000
const MAX_MODEL_STEP_RESUMES = 3

/** The durable model step was cut off (restart, timeout), not failed by the model or the provider. */
function isInterruptedStep(error: unknown): boolean {
  return /exceeded max retries/i.test(errorText(error))
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") return error.message
  return typeof error === "string" ? error : "Something went wrong running this turn."
}

export async function agentTurn({ chatId, turnId }: { chatId: string; turnId: string }): Promise<TurnOutcome> {
  "use workflow"
  const { workflowRunId } = getWorkflowMetadata()
  let outcome: TurnOutcome = { status: "completed" }
  try {
    const input = await loadTurnStep(chatId, turnId)
    if ("skip" in input) {
      if (input.skip === "stopped") await markIdleStep(chatId, turnId)
      return { status: input.skip }
    }
    const turn = { chatId, docId: input.docId, turnId }

    const controller = new AbortController()
    let stopped = false
    const stop = stopHook.create({ token: stopTokenFor(turnId) })
    void stop.then(() => {
      stopped = true
      controller.abort()
    })

    let seen: SeenRevisions = input.seen
    let noted: NotedRevisions = {}
    // The prompt of the latest model step, and the prompt to continue from after an interruption.
    let lastPrompt: LanguageModelV4Prompt | undefined
    let resumeFrom: LanguageModelV4Prompt | undefined
    const tools = buildDocTools(input.schemas, async (name, toolInput, toolCallId) => {
      const result = await documentToolStep(name, toolInput, turn, toolCallId, seen, input.startSeq)
      seen = result.seen
      return result.output
    })

    const agent = new WorkflowAgent({
      model: registryModel(input.modelRef),
      instructions: input.system,
      tools,
      stopWhen: [isLoopFinished(), isStepCount(MAX_MODEL_STEPS)],
      // One at a time, in model order: two writes of one step land in the order they were written.
      toolCallConcurrency: 1,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      providerOptions: input.providerOptions,
      prepareStep: async ({ messages }) => {
        const base = resumeFrom ?? messages
        resumeFrom = undefined
        const changes = await changesNoteStep(turn, seen, noted)
        noted = changes.noted
        const trimmed = trimHistory(base)
        lastPrompt = changes.note ? [...trimmed, { role: "user", content: [{ type: "text", text: changes.note }] }] : trimmed
        return { messages: lastPrompt }
      },
    })

    let streamError: string | undefined
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await agent.stream({
          messages: input.messages,
          writable: getWritable<ChatStreamPart>(),
          abortSignal: controller.signal,
          timeout: TIMEOUTS,
          sendFinish: false,
          preventClose: true,
        })
        if ("error" in result) streamError = errorText(result.error)
        break
      } catch (error) {
        // An abort can reject the agent; anything else is a real failure.
        if (stopped) break
        // The model step runs once (maxRetries 0): a server restart or a function timeout in the
        // middle of it fails the step. Continue the loop from that step's prompt; its partial
        // output is dropped by the reset-step chunk the retried step writes first.
        if (attempt >= MAX_MODEL_STEP_RESUMES || !lastPrompt || !isInterruptedStep(error)) throw error
        resumeFrom = lastPrompt
      }
    }

    // Awaited after the abort settled, so the partial output is complete.
    await persistTurnStep({ chatId, turnId, runId: workflowRunId, stopped })
    if (streamError && !stopped) {
      await markFailedStep(chatId, turnId, streamError, false)
      outcome = { status: "failed", error: streamError }
    } else {
      await markIdleStep(chatId, turnId)
      outcome = { status: stopped ? "stopped" : "completed" }
    }
  } catch (error) {
    const message = errorText(error)
    // Release only once the reply is saved or recorded as pending.
    let kept = true
    try {
      await persistTurnStep({ chatId, turnId, runId: workflowRunId, stopped: false })
    } catch {
      kept = false
    }
    if (kept) await markFailedStep(chatId, turnId, message, true)
    else await notifyTurnErrorStep(message)
    outcome = { status: "failed", error: message }
  } finally {
    await closeTurnStreamStep()
  }
  return outcome
}
