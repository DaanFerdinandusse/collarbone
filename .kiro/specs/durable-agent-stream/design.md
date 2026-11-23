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

### Component 1: Workflow (`skeleton/src/agent/workflow.ts`)

```ts
export async function agentTurn(input: { chatId: string; turnId: string }): Promise<void>  // "use workflow"
```

Loads the turn in a step, builds a `WorkflowAgent` with the document tools and `stopWhen`, streams to
`getWritable()` with `sendFinish: false` and `preventClose: true`, then persists, releases and closes in steps.

### Component 2: Steps (`skeleton/src/agent/steps.ts`, step-only module)

```ts
export async function writeBlocksStep(input: WriteBlocksInput, turn: TurnRef, toolCallId: string): Promise<ToolOutcome>
export async function persistTurnStep(turn: TurnRef, message: UIMessage): Promise<void>
export async function releaseTurnStep(turn: TurnRef): Promise<void>
```

`opId = <turnId>:<toolCallId>`, so a retried step resubmits the same Submission.

### Component 3: Stream parts and transform (`skeleton/src/agent/stream.ts`, pure)

```ts
type ChatStreamPart = /* model parts */ | { type: 'data-doc-op'; id: string; data: Applied; transient: true }
function createChatUIChunkTransform(opts: { uiStartIndex: number; messageId: string }): TransformStream<ChatStreamPart, UIMessageChunk>
function assistantMessageIdFor(turnId: string): string   // `a-${turnId}`
```

### Component 4: Routes (`skeleton/src/agent/routes.ts`)

`POST /api/chats/[chatId]/messages`, `GET /api/chats/[chatId]/stream`, `POST /api/chats/[chatId]/stop`,
`GET /api/chats/[chatId]`. Apps re-export them in one line each.

### Component 5: Turn guard (`skeleton/src/db/chat-store.ts`)

```ts
function withTurnGuard<T>(turn: TurnRef, fn: (tx: Tx) => Promise<T>): Promise<T>   // throws TurnSupersededError (FatalError)
```

## Data Models

### Model 1: Chat tables

```
chats      (id, doc_id, messages jsonb, active_turn_id, active_run_id, stop_requested_at, pending_run_id, ...)
chat_turns (id, chat_id, status, ...)
files      (id, chat_id, name, media_type, bytes bytea, created_at)
```

### Model 2: Turn reference

```ts
interface TurnRef { chatId: string; docId: string; turnId: string }
```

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
**Response**: The transport reconnects with `startIndex` = chunks received; the run is unaffected.

### Error Scenario 2: Step failure

**Condition**: A Tool_Step throws a retryable error.
**Response**: The workflow retries the step with the same `opId`; the Document_Store returns the stored result.

### Error Scenario 3: Superseded turn

**Condition**: The Turn_Lock moved to a newer Turn.
**Response**: `TurnSupersededError` (a `FatalError`); no write; the run ends.

## Testing Strategy

### Unit Testing Approach

Vitest with the Mock_Model and in-memory PGlite: 409 on a second Turn, duplicate turnId streams the same run, 204 when
idle, stop saves the partial reply. End to end in `apps/travel/e2e` (Playwright, Mock_Model): close the tab mid-tool
and reopen, reload mid-stream, two tabs and stop in one, offline for 10 s, double submit.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0, `numRuns` >= 100. Properties 1 and 2 are pure, over arbitrary part
sequences: `skeleton/src/agent/stream.property.test.ts`. Properties 3 and 4 are model-based over the steps and the
Chat_Store on in-memory PGlite with a scheduler for interleavings: `skeleton/src/agent/turn.property.test.ts`. Each
test is tagged `// Feature: durable-agent-stream, Property N: <title>`.
