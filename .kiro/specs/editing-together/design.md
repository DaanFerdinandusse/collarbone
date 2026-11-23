# Design Document: editing-together

## Overview

Agent and person edit one Document through the same channel: operations addressed by block id, accepted or
rejected by the pure core (`document-ops`) inside one server transaction. The client keeps three things per block:
the Baseline (last server state), the editor state, and a dirty flag. Human edits are diffed against the Baseline
and posted as human Submissions; agent edits arrive as `data-doc-op` stream parts and are applied unless the block is
dirty. Locks are client-side: a ghost, or a block an `update_block`/`remove_block` call names until its result.

Contract: #[[file:docs/architecture.md]] section 7.

## Architecture

```mermaid
sequenceDiagram
  participant P as Person (editor)
  participant C as Document_Session
  participant S as Document_Store
  participant A as Agent run
  P->>C: types in block b (b becomes dirty)
  A->>S: update b (expectedV = 3)
  C->>S: human update b (debounced 400 ms)
  S-->>C: human op accepted, b.v = 4
  S-->>A: agent op rejected: conflict, current b
  A-->>P: "Kept your price: € 520"
  S-->>C: data-doc-op entries by seq (agent op on b never applied)
```

## Components and Interfaces

### Component 1: Diff (`skeleton/src/doc/diff.ts`, pure)

```ts
function diffDocs(baseline: Block[], current: Array<Pick<Block, 'id' | 'type' | 'data'>>): Op[]
function normalizeEditorDefaults(block: Pick<Block, 'id' | 'type' | 'data'>, registry: BlockRegistry): typeof block
```

Order of output: removes, then inserts and moves in document order (anchored on the previous id), then updates.
Ghost ids are stripped from both sides before diffing.

### Component 2: Document_Session (`skeleton/src/client/use-document-session.ts`)

```ts
interface DocumentSession {
  doc: Doc
  dirty: ReadonlySet<BlockId>
  locked: ReadonlySet<BlockId>
  onEditorChange(current: Array<Pick<Block, 'id' | 'type' | 'data'>>): void   // marks dirty, schedules flush
  flush(): Promise<void>                                                      // blur, visibility, before a turn
  receive(entry: Applied): void                                               // from data-doc-op parts
}
```

The rules live in the pure client sync state in `skeleton/src/doc/client-sync.ts` (`createClientSync`, `editLocal`,
`takeFlush`, `receive`, `rebase`, `dirtyIds`), so they are testable without React: `receive` applies entries by `seq`,
skipping blocks that are dirty; a settled human op clears `dirty` for its blocks and adopts the server block. The
React hook in `skeleton/src/client` only wires it to timers, the network and the editor.

### Component 3: Editor_Bridge (`skeleton/src/editor`)

- `lock-plugin.ts`: a transaction filter that rejects user transactions touching a node whose id is locked;
  Programmatic_Writes carry a meta flag and pass.
- `programmatic.ts`: `withProgrammaticWrite(editor, fn)` sets the flag and restores caret and scroll.

## Data Models

### Model 1: Session state

```ts
interface SessionState {
  doc: Doc                         // server truth as known
  baseline: Map<BlockId, Block>
  dirty: Set<BlockId>
  inFlight: Map<string, Submission> // opId -> submission, resent with the same opId on retry
  locked: Set<BlockId>
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Client and server converge under any interleaving

For any sequence of agent and human Submissions and any delivery schedule of the resulting Applied_Entries to the client (reordered, duplicated, dropped and re-sent, or interrupted by a reload), once every entry and every pending human Op has been delivered the client Document equals the server Document.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: A value the person set survives until the person or an agent that read it changes it

For any interleaving of human edits and agent updates, a value the person set in a Block is still in the server Document unless a later human Op changed it or an agent Op whose `expectedV` equals the revision created by the person's change replaced it.

**Validates: Requirements 2.1, 2.2**

### Property 3: Diffing a document against itself yields no operations

For any Document, and for any editor rendering of it that differs only in BlockNote default-filled props, `diffDocs` returns an empty list.

**Validates: Requirements 3.1, 3.2**

### Property 4: Applying a diff reproduces the target document

For any two Documents A and B without ghost blocks, applying `diffDocs(A, B)` to A as a human Submission yields a Document whose block ids, order, types and data equal those of B.

**Validates: Requirements 4.1, 4.3**

### Property 5: A dirty block is never overwritten on the client

For any client state with a set of Dirty_Blocks and any sequence of incoming Applied_Entries, the editor content of each Dirty_Block stays the person's content until the person's pending Op settles.

**Validates: Requirements 5.1, 5.2**

## Error Handling

### Error Scenario 1: Human submission fails on the network

**Condition**: `POST /api/docs/[docId]/ops` fails or times out.
**Response**: Keep the blocks dirty; retry with the same `opId` (the server's idempotence makes this harmless).

### Error Scenario 2: Agent op on a dirty block

**Condition**: An Applied_Entry for a Dirty_Block arrives.
**Response**: Skip it in the editor; the pending human op settles it on the server and the client adopts the server block.

### Error Scenario 3: Structural race

**Condition**: The agent removes a block the person is editing.
**Response**: The person's edit wins on the server: the agent's remove carries a stale `expectedV` and is rejected.

## Testing Strategy

### Unit Testing Approach

Vitest: debounce and flush triggers with fake timers; the lock plugin in a headless BlockNote editor; caret and
scroll restored after a programmatic write (jsdom where possible, otherwise Playwright in `apps/travel/e2e`).

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0, `numRuns` >= 100. Properties 1, 2 and 5 are model-based
(`fc.commands` with `fc.asyncModelRun`/`fc.scheduledModelRun`, or generated schedules) over the pure client sync
state and an in-memory server built from `commitSubmission`. Properties 3 and 4 are plain properties over `diffDocs`.
Files: `skeleton/src/doc/diff.property.test.ts` (3, 4), `skeleton/src/doc/client-sync.property.test.ts` (1, 5) and
`skeleton/src/doc/editing.property.test.ts` (2), each test tagged `// Feature: editing-together, Property N: <title>`.
