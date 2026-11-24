# Design Document: editing-together

## Overview

Agent and person edit one Document through the same channel: operations addressed by block id, accepted or
rejected by the pure core (`document-ops`) inside one server transaction. The client keeps three things per block:
the Baseline (last server state), the editor state, and a dirty flag. Human edits are diffed against the Baseline
and posted as human Submissions; agent edits arrive as `data-doc-op` stream parts and are applied unless the block is
dirty. Locks are client-side: a ghost, or a block an `update_block`/`remove_block` call names until its result.
The pure rules live in `skeleton/src/doc` (`diff.ts`, `client-sync.ts`); `skeleton/src/client` wires them to the
network and the chat, and `skeleton/src/editor` to BlockNote.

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
type BlockList = readonly BlockContent[] | Pick<Doc, 'blocks'>     // BlockContent = Pick<Block, 'id' | 'type' | 'data'>
function diffDocs(baseline: BlockList, current: BlockList): Op[]
```

Order of output: removes first, then one pass over `current` in document order emitting inserts, moves (anchored
on the previous id) and updates. A block keeps its place when it is on a longest increasing run of baseline
positions, so the number of moves is minimal. A block whose type changed is removed and inserted again with the
same id. Ghost ids are ignored on both sides; a repeated id in `current` counts once.

BlockNote's default-filled props are not handled here: the editor mapping (`skeleton/src/editor/mapping.ts`:
`fromEditorBlock`, `readEditorBlocks`, `canonicalContent`, `keepStoredForm`) drops them and reports a block the
person did not change in its stored form, so loading a document into the editor creates no op.

### Component 2: Client sync state (`skeleton/src/doc/client-sync.ts`, pure)

```ts
interface InFlight { readonly opId: string; readonly ops: readonly Op[] }
interface ClientSync {
  readonly base: Doc                  // the server document, built only from log entries applied in seq order
  readonly local: readonly Block[]    // what the editor shows: base plus the person's unconfirmed edits
  readonly inFlight: readonly InFlight[]
  readonly early: readonly Applied[]  // entries received ahead of a missing seq
}
function createClientSync(doc: Doc): ClientSync
function editLocal(state: ClientSync, next: readonly BlockContent[]): ClientSync
function takeFlush(state: ClientSync, opId: string, registry: DataValidator): { state: ClientSync; submission: Submission | null }
function receive(state: ClientSync, entries: readonly Applied[]): ClientSync
function rebase(oldBase: Doc, local: readonly Block[], newBase: Doc, dirty: ReadonlySet<BlockId>): Block[]
function dirtyIds(state: ClientSync): Set<BlockId>
function sentView(state: ClientSync): Doc
function inFlightSubmissions(state: ClientSync): Submission[]
function missingSince(state: ClientSync): number | null   // the seq to read the log from after a gap
```

`receive` moves `base` forward by `seq` and rebases the person's intent on it: a block the person has not touched
takes the server's version; a dirty block keeps the person's version (the pending op settles it on the server, where
the person wins); a dirty block the agent removed is put back. Once an in-flight submission is acknowledged its
blocks are no longer dirty.

### Component 3: Document_Session (`skeleton/src/client`)

```ts
// use-document-session.ts
function useDocumentSession(opts: { initialDoc: Doc; registry: Registry; chat: ChatSession }): DocumentSession
interface DocumentSession {
  doc: Doc                        // server state plus the person's unsent edits
  ghosts: Ghost[]                 // from partial tool inputs; never part of doc
  lockedIds: ReadonlySet<BlockId>
  dirtyIds: ReadonlySet<BlockId>
  saveState: 'saved' | 'saving' | 'offline' | 'error'
  editLocal(blocks: BlockContent[]): void
  flush(): Promise<void>
}
// document-sync.ts: the engine, with no React
function createDocumentSync(initial: Doc, registry: DataValidator, io: DocumentSyncIO, options?: DocumentSyncOptions): DocumentSync
interface DocumentSync {
  getSnapshot(): DocumentSyncSnapshot; subscribe(listener: () => void): () => void
  editLocal(blocks: readonly BlockContent[]): void; receive(entries: readonly Applied[]): void
  flush(options?: { keepalive?: boolean }): Promise<void>; retry(): void; catchUp(): Promise<void>; dispose(): void
}
// document-io.ts: documentIO(docId) posts to /api/docs/[docId]/ops and reads /api/docs/[docId]?since=<seq>
// agent-work.ts: agentWork(messages, registry, { status, committed, blocks }) -> { ghosts, lockedIds }
```

`createDocumentSync` debounces edits for 400 ms and flushes on demand. The hook flushes on a hidden tab and on
`pagehide` (with `keepalive`); the editor flushes on blur; the workspace calls `flush()` before `chat.send`. A
submission that fails on the network is resent with the same `opId` (1, 3, 8 and 15 s); a 4xx leaves flight and sets
`saveState` to `error`. A gap in `seq` triggers `catchUp`, which also runs when the chat status changes, the network
comes back or the tab becomes visible. `agentWork` derives ghosts and locks from the chat's tool parts.

### Component 4: Editor_Bridge (`skeleton/src/editor`)

- `work-plugin.ts`: one ProseMirror plugin (`createWorkPlugin`). Its transaction filter refuses the person's changes
  to locked blocks and any nesting (`hasNesting`); transactions marked `PROGRAMMATIC_META` pass. Its decorations draw
  the lock ring and the "Agent is writing" chip, the settle animation, and ghosts as widgets at their anchor, so a
  ghost is never a node of the editor's document.
- `apply.ts`: `applyToEditor(editor, targetBlocks, dirtyIds, registry, work?)` applies the difference between what the
  editor holds and the session's document in one transaction marked `PROGRAMMATIC_META`, kept out of undo, and never
  touches a dirty block; `setWork(editor, { locked?, settling?, ghosts? })` updates the plugin state.
- `blocknote-editor.tsx` with `viewport.ts`: keeps the caret and the scroll position across programmatic writes
  (`captureAnchor`, `restoreAnchor`), follows the block being written, and holds the follow camera after a click or a
  keystroke in the document; the "Jump to latest" pill brings it back.
- `schema.tsx`: the BlockNote schema from the registry, with an unsupported-block card for unknown types.
  `custom-block.tsx`: a custom block's `Render` in mode `edit` with a `BlockEdit` (`edit.set`, `edit.text`).
  `mapping.ts`: BlockNote blocks to stored blocks and back.

## Data Models

### Model 1: Client sync state

`ClientSync` (Component 2) is the whole client state: `base`, `local`, `inFlight` and `early`. Dirty blocks are
derived (`dirtyIds`: blocks with an unsent or in-flight insert, update or remove; a move does not count). `DocumentSyncSnapshot`
adds `saveState` and the set of every `opId` received, which `agentWork` uses to tell which tool calls have landed.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Client and server converge under any interleaving

For any sequence of agent and human Submissions and any delivery schedule of the resulting Applied_Entries to the client (reordered, duplicated, dropped and re-sent, or interrupted by a reload), once every entry and every pending human Op has been delivered the client Document equals the server Document.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: A value the person set survives until the person or an agent that read it changes it

For any interleaving of human edits and agent updates, a value the person set in a Block is still in the server Document unless a later human Op changed it or an agent Op whose `expectedV` equals the revision created by the person's change replaced it.

**Validates: Requirements 2.1, 2.2**

### Property 3: Diffing a document against itself yields no operations

For any Document, `diffDocs` of the Document against itself, or against a structurally equal copy of it (as after a JSON round trip), returns an empty list.

**Validates: Requirements 3.1, 3.2**

### Property 4: Applying a diff reproduces the target document

For any two Documents A and B without ghost blocks, applying `diffDocs(A, B)` to A as a human Submission yields a Document whose block ids, order, types and data equal those of B.

**Validates: Requirements 4.1, 4.3**

### Property 5: A dirty block is never overwritten on the client

For any client state with a set of Dirty_Blocks and any sequence of incoming Applied_Entries, the editor content of each Dirty_Block stays the person's content until the person's pending Op settles.

**Validates: Requirements 5.1, 5.2**

### Property 6: A field the person changed during the agent's turn keeps the person's value

For any document and any interleaving, within one agent turn, of the person's updates, agent reads, agent updates and agent removals, every field the person changed since the turn began still holds the person's latest value, and no Block the person edited is removed.

**Validates: Requirements 2.4, 2.5**

## Error Handling

### Error Scenario 1: Human submission fails on the network

**Condition**: `POST /api/docs/[docId]/ops` fails or times out.
**Response**: Keep the blocks dirty; retry with the same `opId` (the server's idempotence makes this harmless).
While the browser is offline `saveState` is `offline` and nothing retries until the network is back. A 4xx answer
is not retried: the submission leaves flight, the edit stays local and `saveState` is `error`.

### Error Scenario 2: Agent op on a dirty block

**Condition**: An Applied_Entry for a Dirty_Block arrives.
**Response**: Skip it in the editor; the pending human op settles it on the server and the client adopts the server block.

### Error Scenario 3: Structural race

**Condition**: The agent removes a block the person is editing.
**Response**: The person's edit wins on the server: the agent's remove carries a stale `expectedV` and is rejected.

## Testing Strategy

### Unit Testing Approach

Vitest: debounce, retry, offline, 4xx and gap catch-up of `createDocumentSync` with fake timers
(`skeleton/src/client/document-sync.test.ts`); ghosts and locks from tool parts (`skeleton/src/client/agent-work.test.ts`);
the lock and flatness filters and ghost widgets on a plain `EditorState` with the editor's schema
(`skeleton/src/editor/work-plugin.test.ts`, because a headless BlockNote editor installs no ProseMirror plugins);
the BlockNote mapping, default-filled props included (`skeleton/src/editor/mapping.test.ts`). Caret preservation,
locks and conflicts in the running app are checked in `apps/travel/e2e/editing.spec.ts`.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0. Property 1 is model-based (`fc.commands` with `fc.modelRun`) over the
pure client sync state and an in-memory server built from `commitSubmission`, 300 runs. Property 2 is a generated
action sequence over `commitSubmission`, 300 runs. Property 5 drives a headless BlockNote editor
(`createHeadlessEditor` from `skeleton/src/editor/test-support.ts`) through `applyToEditor` with generated agent and
human commands, 120 runs. Properties 3 and 4 are plain properties over `diffDocs`, 300 runs. Files:
`skeleton/src/doc/diff.property.test.ts` (3, 4), `skeleton/src/doc/client-sync.property.test.ts` (1),
`skeleton/src/doc/editing.property.test.ts` (2), `skeleton/src/editor/dirty-block.property.test.ts` (5) and
`skeleton/src/agent/person-fields.property.test.ts` (6: generated turns over `planSubmission` and `applyOps`, 300
runs; `applyOps` records the changed fields on a person's update, `personChangedFields` reads them from the log
entries since the turn's `startSeq`, and `planSubmission` keeps them), each test
tagged `// Feature: editing-together, Property N: <title>`.
