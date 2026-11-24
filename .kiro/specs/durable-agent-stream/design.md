# Design Document: durable-agent-stream

## Overview

One Turn is one Workflow run. The
POST route takes the Turn_Lock, stores the user message and starts the run with ids only; the run streams to a
durable Run_Stream that any tab can read from any position. Tool bodies are steps: they submit document operations
through the Document_Store inside a turn-guarded transaction and write `data-doc-op` parts to the Run_Stream. The
workflow saves the assistant message once, then releases the lock and closes the stream.

Contract: #[[file:docs/architecture.md]] section 6. Steering: `agent-runtime.md`.

## Architecture

```mermaid
sequenceDiagram
  participant B as Browser tab
  participant P as POST messages
  participant W as Workflow run
  participant S as Tool step
  participant D as Postgres
  participant L as GET stream listener
  B->>P: prompt (turnId)
  P->>D: take Turn_Lock, store user message
  P->>W: start(ids only) via after()
  P-->>B: run stream
  W->>S: write_blocks(input, toolCallId)
  S->>D: tx: assert turn, submitOps
  S->>W: data-doc-op part (transient)
  B--xP: tab closed
  B->>L: reload: GET ?startIndex=n
  L-->>B: replay from 0, skip n UI chunks
  W->>D: save a-turnId once, release lock
  W-->>L: stream closes
```

## Components and Interfaces

`skeleton/src/agent/README.md` lists every file and the invariants; this section names the seams.

### Component 1: Workflow (`skeleton/src/agent/workflow.ts`)

```ts
type TurnOutcome = { status: 'completed' | 'stopped' | 'failed' | 'superseded'; error?: string }
export async function agentTurn(input: { chatId: string; turnId: string }): Promise<TurnOutcome>  // "use workflow"
```

Loads the turn in a step (`loadTurnStep`: the system prompt, the history, the model reference, the tool input
schemas as JSON Schema and the revisions the agent has seen). Builds a `WorkflowAgent` with the document tools
(`buildDocTools` in `tools.ts`, envelope-only validation), `stopWhen` (at most 40 model steps), the stop hook and
`prepareStep`, which adds the `<document_changes>` note from `changesNoteStep`. Streams to `getWritable()` with
`sendFinish: false` and `preventClose: true`, then persists, releases and closes in steps. When a model step is cut off
(a restart or a timeout; it runs with `maxRetries: 0`), the workflow continues the loop from that step's prompt, at
most 3 times. The seen revisions are a workflow variable, rebuilt from step results on every replay.

### Component 2: Steps (`skeleton/src/agent/steps.ts`, step-only module)

```ts
export async function loadTurnStep(chatId: string, turnId: string): Promise<TurnInput | { skip: 'superseded' | 'stopped' }>
export async function documentToolStep(name: DocToolName, input: Record<string, unknown>, turn: TurnRef,
  toolCallId: string, seen: SeenRevisions): Promise<{ output: DocToolOutput | ReadDocumentOutput; seen: SeenRevisions }>
export async function changesNoteStep(turn: TurnRef, seen: SeenRevisions, noted: NotedRevisions):
  Promise<{ note: string | null; noted: NotedRevisions }>   // blocks the person changed since the agent saw them
export async function persistTurnStep(args: { chatId: string; turnId: string; runId: string; stopped: boolean }): Promise<boolean>
export async function markIdleStep(chatId: string, turnId: string): Promise<void>
export async function markFailedStep(chatId: string, turnId: string, error: string, notifyStream: boolean): Promise<void>
export async function notifyTurnErrorStep(error: string): Promise<void>
export async function closeTurnStreamStep(): Promise<void>
```

`opId = <turnId>:<toolCallId>` and block ids are hashed from the opId (`opIdFor`, `blockIdFor` in `doc-tools.ts`), so
a retried step resubmits the same Submission. `expectedV` comes from the revisions the agent has seen, never from the
model. `steps.ts` is listed in `sideEffects` in `skeleton/package.json`; a step module missing from that list is
dropped from the step bundle ("Step function not registered").

### Component 3: Stream parts and transform (`skeleton/src/agent/stream.ts`, pure)

```ts
interface DocOpPart { type: 'data-doc-op'; id: string; data: Applied; transient: true }
type ChatStreamPart = ModelCallStreamPart<ToolSet> | DocOpPart | TurnMarkerPart | TurnErrorPart
function createChatUIChunkTransform(opts: { uiStartIndex?: number; messageId?: string }): TransformStream<ChatStreamPart, UIMessageChunk>
function assistantMessageIdFor(turnId: string): string   // `a-${turnId}`
function messageToUIChunks(message: UIMessage, opts: { messageId: string; errorText?: string }): UIMessageChunk[]
```

`turn-stream.ts` reads a run's stream for the UI response (`turnUIStream`) and for the saved message
(`readTurnMessage`, up to the turn marker).

### Component 4: Routes and workspace (`skeleton/src/agent/routes.ts`, `workspace.ts`)

```ts
function createWorkspaceApi(app: AppConfig): {
  routes: {
    messages: { POST }; stream: { GET }; stop: { POST }; chat: { GET }   // app/api/chats/[chatId]/...
    doc: { GET }; ops: { POST }                                         // app/api/docs/[docId]/...
    files: { POST, GET }; workspaces: { POST }
  }
  listWorkspaces(); createWorkspace(input?); loadWorkspace(docId)
}
function installCollarbone(app: AppConfig): void   // install.ts: the app, the model resolver, loadDoc, loadFile on globalThis
```

`chat.GET` is the healed chat snapshot the Chat_Session re-reads after a stream; `workspaces.POST` creates a
document and its chat over HTTP for scripts and e2e. The listener binds a mid-stream reconnect to its run with the
`x-chat-run-id` header (`RUN_HEADER`). Apps re-export each route in one line from `collarbone.server.ts`.

### Component 5: Turn guard (`skeleton/src/db/turn-guard.ts`)

```ts
interface TurnRef { chatId: string; docId: string; turnId: string }
class TurnSupersededError extends FatalError
function assertTurnActive(tx: DbTx, turn: Pick<TurnRef, 'chatId' | 'turnId'>): Promise<void>
function turnGuard(turn: Pick<TurnRef, 'chatId' | 'turnId'>): (tx: DbTx) => Promise<void>   // the `guard` option of submitOps
```

### Component 6: Model (`skeleton/src/agent/model.ts`, `registry-model.ts`, `codex/`)

`agentModelRef(env)`: `AGENT_MODEL=mock:<script>` selects the Mock_Model whatever the provider; otherwise
`<AGENT_PROVIDER>/<AGENT_MODEL or the provider's default>` (`anthropic/claude-opus-5-5` by default). `modelProblem(env)`
says in words why no turn can run (no `ANTHROPIC_API_KEY`, no `OPENAI_API_KEY`, no usable `CODEX_TOKEN_KEY`, an
unknown mock script). `RegistryModel` serialises as `{ ref }` and resolves inside the model step; attachments travel
as `collarbone-file:<id>` URLs and the model step loads the bytes. The `codex` provider keeps its tokens encrypted in
the `codex_credentials` table (`codex/token-store.ts`).

### Component 7: Chat_Session (`skeleton/src/client/use-chat-session.ts`, `chat-transport.ts`)

`useChatSession({ chatId, initialMessages, resume })` returns `{ messages, status, error, send, stop, subscribeDocOps }`.
A resume after a reload replays the run from chunk 0 (committed doc ops are skipped by `seq`); only the transport's own
mid-stream reconnects use `startIndex > 0`. It reconnects on mount, on a visible tab and when the network comes back
(after 1, 3 and 8 s on failure), and re-reads the chat snapshot after a stream. 204 and 205 become a bare finish.

## Data Models

### Model 1: Chat tables (`skeleton/src/db/schema/chat.ts`, `files.ts`)

```
chats      (id, doc_id unique, messages jsonb, active_turn_id, active_run_id, stop_requested_at, pending_run_id, ...)
chat_turns (id, chat_id, status, ...)
files      (id, chat_id -> chats.id, name, media_type, bytes bytea, created_at)   -- PDF or PNG/JPEG/GIF/WebP, max 10 MB
```

One document has one chat.

### Model 2: Message parts the client sees

The assistant message has id `a-<turnId>` and metadata `{ turnId, kind: 'turn', createdAt, stopped? }`. Tool parts
are `tool-<name>` with `state` `input-streaming` (partial `input`), `input-available`, `output-available` (output
`DocToolOutput { summary, accepted, rejected }` or `ReadDocumentOutput { outline, blocks }`) or `output-error`.
`data-doc-op` is transient: it never appears in `message.parts` and reaches the client through `onData`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Resuming from any chunk index yields the same messages

For any Run_Stream of model parts and `data-doc-op` parts and any index n up to the number of UI chunks, the UI chunks before n concatenated with the transform's output for `uiStartIndex = n` rebuild the same UI messages as the transform's full output.

**Validates: Requirements 2.1, 2.4**

### Property 2: Document operations survive the stream transform

For any Run_Stream, the `data-doc-op` parts that come out of the UI_Chunk_Transform are exactly the ones that went in, with equal data, in the same order, and none is duplicated across a resume.

**Validates: Requirements 3.1, 3.2**

### Property 3: The assistant message is saved exactly once

For any Turn that ends by finishing, failing, being stopped or having a step retried, the Chat_Store holds exactly one message with id `a-<turnId>`.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 4: A write from a turn that is no longer active never lands

For any interleaving of Tool_Step writes with lock moves (a new Turn starts) and stop requests, every write whose Turn did not hold the Turn_Lock at commit time leaves the Document and the Op_Log unchanged.

**Validates: Requirements 5.1, 5.2, 5.3**

## Error Handling

### Error Scenario 1: Function timeout on the listener

**Condition**: The Listener function hits its time limit.
**Response**: The transport reconnects with `startIndex` = chunks received, bound to its run by `x-chat-run-id`; the run is unaffected. The listener closes about 1.5 s after the run is terminal, so a dead run never hangs a client.

### Error Scenario 2: Step failure

**Condition**: A Tool_Step throws a retryable error.
**Response**: The workflow retries the step with the same `opId`; the Document_Store returns the stored result.

### Error Scenario 3: Superseded turn

**Condition**: The Turn_Lock moved to a newer Turn.
**Response**: `TurnSupersededError` (a `FatalError`); no write; the tool call ends with an error ("The person stopped this reply.") and the run ends.

### Error Scenario 4: No model configured

**Condition**: The Model_Provider has no key or sign-in and `AGENT_MODEL` names no mock script.
**Response**: `POST /messages` answers 503 `{ error: 'unavailable:model', message }`; nothing is locked.

### Error Scenario 5: Interrupted model step

**Condition**: A restart or a function timeout cuts off a model step.
**Response**: The workflow continues the loop from that step's prompt, at most 3 times; the retried step's `reset-step` chunk drops the partial output. `instrumentation.ts` starts the Workflow world so the local world re-enqueues interrupted runs.

## Testing Strategy

### Unit Testing Approach

Vitest with the Mock_Model and in-memory PGlite: `skeleton/src/agent/routes.test.ts` (503 with no model, 409 on a
second Turn, the same turn id streams the same run, a finished turn id replays its reply, 204 and 205, stop, human ops
forced to actor `human` with 400 and 404, files with 413 and 415), `doc-tools.test.ts`, `registry-model.test.ts`,
`model.test.ts`, `skeleton/src/client/chat-transport.test.ts` and `skeleton/src/testing/mock-model.test.ts`.
`skeleton/src/testing/runtime-probe.ts` is a manual live probe that starts `next dev` on port 3100 (basic turn, cut
and re-attach, conflict, busy, stop, restart). End to end in `apps/travel/e2e/reliability.spec.ts` (Playwright,
Mock_Model). There is no automated test of the `useChatSession` hook itself.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0 through `@fast-check/vitest`. Properties 1 and 2 are pure, over
arbitrary part sequences, 200 runs each: `skeleton/src/agent/stream.property.test.ts`. Property 3 runs generated turn
event sequences over the Chat_Store on in-memory PGlite, 100 runs; Property 4 races writes against lock moves and stop
requests with `fc.scheduler()` over the Document_Store with `turnGuard`, 100 runs: `skeleton/src/agent/turn.property.test.ts`.
Each test is tagged `// Feature: durable-agent-stream, Property N: <title>`.
