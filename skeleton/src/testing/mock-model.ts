// The scripted model (AGENT_MODEL=mock:<name>, docs/architecture.md section 13). It plays a fixed
// sequence of text and tool calls in small chunks with delays, so ghosts, reloads mid-stream and
// edits during a write can be tested without a key, deterministically.
//
// A turn is split into model calls: each call plays the steps up to and including a run of tool
// calls; the agent loop runs the tools and calls the model again for the rest. Which call this is
// follows from the prompt itself (user messages so far, assistant messages since the last one), so
// a retried or resumed run plays the same thing again.

import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider"

import { CHANGES_NOTE_TAG } from "../agent/prompt"
import { blockText } from "../doc/outline"
import type { Actor, BlockId, Doc } from "../doc/types"

export type MockToolName = "write_blocks" | "update_block" | "remove_block" | "move_block" | "read_document"

/** One block of the current document, as a mock step's input function sees it. */
export interface OutlineItem {
  id: BlockId
  type: string
  v: number
  by: Actor
  /** The block's visible text on one line. */
  text: string
  data: unknown
}

export interface MockContext {
  /** The document as it is when this model call starts. */
  outline: OutlineItem[]
  /** The runtime's note about blocks the person changed since the agent's last step, if any. */
  note: string | null
}

export type MockStep =
  | { say: string; chunkMs?: number }
  | { tool: MockToolName; input: unknown | ((ctx: MockContext) => unknown); chunkMs?: number }
  | { wait: number }

/** Turn i answers the i-th user message. */
export type MockTurn = MockStep[]

export interface MockScript {
  readonly name: string
  readonly turns: readonly MockTurn[]
  /** Turns played for a user message with exactly this text, whatever its position (test hooks). */
  readonly byMessage: Readonly<Record<string, MockTurn>>
}

const DEFAULT_CHUNK_MS = 40
const TOOL_INPUT_CHUNK = 16

const SCRIPTS = Symbol.for("collarbone.mockScripts")
type Holder = { [SCRIPTS]?: Map<string, MockScript> }

function registry(): Map<string, MockScript> {
  const holder = globalThis as Holder
  holder[SCRIPTS] ??= new Map()
  return holder[SCRIPTS]
}

/**
 * Registers a script by name (AGENT_MODEL=mock:<name>). Import the module in instrumentation.ts.
 * `byMessage` maps an exact user message to a turn of its own, so a test can ask for a scenario
 * (a tool error, a slow reply) in any chat without changing the turns the demo plays.
 */
export function defineMockScript(name: string, turns: MockTurn[], options: { byMessage?: Record<string, MockTurn> } = {}): MockScript {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`Mock script name "${name}" must be lowercase letters, digits and dashes.`)
  const script: MockScript = { name, turns, byMessage: options.byMessage ?? {} }
  registry().set(name, script)
  return script
}

export function mockScript(name: string): MockScript | undefined {
  return registry().get(name)
}

export function mockScriptNames(): string[] {
  return [...registry().keys()]
}

export function toOutline(doc: Pick<Doc, "blocks"> | null): OutlineItem[] {
  return (doc?.blocks ?? []).map((block) => ({
    id: block.id,
    type: block.type,
    v: block.v,
    by: block.by,
    text: blockText(block),
    data: block.data,
  }))
}

/** The model calls of one turn: each ends with its run of tool calls; the last may have none. */
export function modelCalls(turn: readonly MockStep[]): MockStep[][] {
  const calls: MockStep[][] = []
  let current: MockStep[] = []
  turn.forEach((step, i) => {
    current.push(step)
    const next = turn[i + 1]
    if ("tool" in step && !(next && "tool" in next)) {
      calls.push(current)
      current = []
    }
  })
  if (current.length > 0 || calls.length === 0) calls.push(current)
  return calls
}

function textOf(message: LanguageModelV4Prompt[number]): string {
  if (typeof message.content === "string") return message.content
  return message.content.map((part) => (part.type === "text" ? part.text : "")).join("")
}

function isNote(message: LanguageModelV4Prompt[number]): boolean {
  return message.role === "user" && textOf(message).trimStart().startsWith(`<${CHANGES_NOTE_TAG}>`)
}

/** Which call of which turn the prompt asks for, the text of that turn's user message and the note that came with it. */
export function locate(prompt: LanguageModelV4Prompt): { turn: number; call: number; note: string | null; message: string } {
  let turn = -1
  let call = 0
  let note: string | null = null
  let text = ""
  for (const message of prompt) {
    if (message.role === "user" && !isNote(message)) {
      turn += 1
      call = 0
      note = null
      text = textOf(message).trim()
    } else if (message.role === "assistant") {
      call += 1
      note = null
    } else if (isNote(message)) {
      note = textOf(message)
    }
  }
  return { turn: Math.max(turn, 0), call, note, message: text }
}

function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}

function words(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? []
}

function pieces(text: string, size: number): string[] {
  const out: string[] = []
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size))
  return out
}

const NO_USAGE = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
}

type Emit = (part: LanguageModelV4StreamPart) => void

async function play(
  steps: readonly MockStep[],
  ids: { turn: number; call: number },
  context: () => Promise<MockContext>,
  emit: Emit,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  let toolCalls = 0
  let texts = 0
  for (const step of steps) {
    if ("wait" in step) {
      await delay(step.wait, signal)
    } else if ("say" in step) {
      const id = `t${ids.turn}-${ids.call}-${texts++}`
      emit({ type: "text-start", id })
      for (const delta of words(step.say)) {
        await delay(step.chunkMs ?? DEFAULT_CHUNK_MS, signal)
        emit({ type: "text-delta", id, delta })
      }
      emit({ type: "text-end", id })
    } else {
      const toolCallId = `mock_${ids.turn}_${ids.call}_${toolCalls++}`
      const input = typeof step.input === "function" ? step.input(await context()) : step.input
      const json = JSON.stringify(input ?? {})
      emit({ type: "tool-input-start", id: toolCallId, toolName: step.tool })
      for (const delta of pieces(json, TOOL_INPUT_CHUNK)) {
        await delay(step.chunkMs ?? DEFAULT_CHUNK_MS, signal)
        emit({ type: "tool-input-delta", id: toolCallId, delta })
      }
      emit({ type: "tool-input-end", id: toolCallId })
      emit({ type: "tool-call", toolCallId, toolName: step.tool, input: json })
    }
  }
  return toolCalls > 0
}

/**
 * The model for one script. `loadDoc` gives the current document for input functions; the
 * document id comes from `providerOptions.collarbone.docId`, which the runtime sets on every call.
 */
export function createMockModel(
  script: MockScript,
  { loadDoc }: { loadDoc: (docId: string) => Promise<Doc | null> },
): LanguageModelV4 {
  const doStream = async (options: LanguageModelV4CallOptions) => {
    const { turn, call, note, message } = locate(options.prompt)
    const turnSteps = script.byMessage[message] ?? script.turns[turn] ?? [{ say: `The mock script "${script.name}" has no reply for message ${turn + 1}.` }]
    const calls = modelCalls(turnSteps)
    const steps = calls[call] ?? []
    const docId = (options.providerOptions?.collarbone as { docId?: unknown } | undefined)?.docId
    const context = async (): Promise<MockContext> => ({
      outline: toOutline(typeof docId === "string" ? await loadDoc(docId) : null),
      note,
    })
    const signal = options.abortSignal
    const stream = new ReadableStream<LanguageModelV4StreamPart>({
      async start(controller) {
        controller.enqueue({ type: "stream-start", warnings: [] })
        try {
          const calledTools = await play(steps, { turn, call }, context, (part) => controller.enqueue(part), signal)
          controller.enqueue({
            type: "finish",
            usage: NO_USAGE,
            finishReason: { unified: calledTools ? "tool-calls" : "stop", raw: undefined },
          })
          controller.close()
        } catch (error) {
          controller.error(error)
        }
      },
    })
    return { stream }
  }

  return {
    specificationVersion: "v4",
    provider: "collarbone.mock",
    modelId: script.name,
    supportedUrls: {},
    doStream,
    async doGenerate() {
      throw new Error("The mock model only streams.")
    },
  }
}
