# Design Document: document-ops

## Overview

`skeleton/src/doc` holds a pure, deterministic document core. A Document is a flat list of Blocks; every change is
an Op addressed by block id and carried in a Submission. `applyOps` accepts or rejects each Op on its own, enforces
"the person wins" through block revisions, and never stores invalid, default-filled or ghost content. The
Document_Store in `skeleton/src/db` runs `applyOps` inside one transaction and appends an Applied_Entry to the
Op_Log; the same entries travel to the browser on the agent's stream, where `replay` applies them by `seq`.

The contract for every name and type here is #[[file:docs/architecture.md]] section 4.

## Architecture

```mermaid
graph LR
  A[Agent tool step] -->|Submission actor=agent| S[submitOps transaction]
  H[Human op capture] -->|Submission actor=human| S
  S -->|SELECT FOR UPDATE| D[(documents)]
  S --> C[applyOps pure]
  C --> S
  S -->|Applied_Entry| L[(doc_ops)]
  S -->|data-doc-op part| ST[Run stream]
  ST --> R[replay on the client]
  L -->|reload: load doc, resume stream| R
```

## Components and Interfaces

### Component 1: Types (`skeleton/src/doc/types.ts`)

```ts
type BlockId = string
interface Block { id: BlockId; type: string; data: unknown; v: number; by: 'agent' | 'human' }
interface Doc { id: string; title: string; blocks: Block[]; seq: number }
type Op =
  | { kind: 'insert'; block: { id: BlockId; type: string; data: unknown }; after: BlockId | null }
  | { kind: 'update'; id: BlockId; data: unknown; expectedV?: number }
  | { kind: 'remove'; id: BlockId; expectedV?: number }
  | { kind: 'move'; id: BlockId; after: BlockId | null }
interface Submission { opId: string; actor: 'agent' | 'human'; ops: Op[] }
interface Applied { seq: number; opId: string; actor: 'agent' | 'human'; ops: Op[] }
```

### Component 2: `applyOps` and `commitSubmission` (`skeleton/src/doc/ops.ts`)

```ts
type RejectReason =
  | 'invalid-op' | 'ghost-id' | 'unknown-type' | 'invalid-data' | 'duplicate-id' | 'not-found' | 'conflict' | 'anchor-missing'
interface Rejected {
  index: number          // position of the op in the submission
  op: unknown            // the op as submitted (it may be malformed)
  reason: RejectReason
  message: string
  current?: Block        // conflict and duplicate-id: the block as it is now
  outline?: string       // anchor-missing, and not-found for the agent: the document outline as text
}
interface ApplyResult { doc: Doc; applied: Applied; rejected: Rejected[] }
function applyOps(doc: Doc, submission: Submission, registry: DataValidator): ApplyResult
// The Op_Log in memory: the duplicate-opId rule lives here, so the store and the tests share it.
interface LogEntry extends Applied { rejected: Rejected[] }
interface LogState { doc: Doc; log: LogEntry[] }
interface SubmitResult { applied: Applied; rejected: Rejected[]; duplicate: boolean }
function commitSubmission(state: LogState, submission: Submission, registry: DataValidator):
  { state: LogState; result: SubmitResult }
```

`DataValidator` is `{ validate(type, data) }`; the block registry implements it. Rules, in order, per Op: op shape
(`opSchema`, else `invalid-op`) → ghost id (`ghost-id`) → then by kind. Insert: id format → uniqueness
(`duplicate-id`) → registry type and zod parse (`unknown-type`, `invalid-data`, also data that `jsonb` cannot hold)
→ anchor (agent: `anchor-missing`; human: append at the end). Update and remove: existence (`not-found`) → revision
rule (human always wins on an existing block; agent needs `expectedV === v`, else `conflict`) → zod parse of the new
data. Move: not after itself → existence → anchor. Accepted ops bump `v` and set `by`. A rejected op leaves the
working document unchanged and the loop continues. Every submission gets a `seq`, also when every op was rejected
(then `applied.ops` is empty), so a retry can be answered from the log and `seq` stays dense.

### Component 3: `replay` (`skeleton/src/doc/replay.ts`)

```ts
function replay(doc: Doc, entries: readonly Applied[]): Doc
function entriesAfterGap(replayed: Doc, entries: readonly Applied[]): Applied[]
```

Skips entries with `seq <= doc.seq` and repeated entries, then applies the stored ops in `seq` order through
`applyEntry` (they were already accepted, so replay needs no registry) and sets `doc.seq`. It stops at the first
gap in `seq`; `entriesAfterGap` returns what is still waiting, and the caller fetches the missing entries.

### Component 4: Document_Store (`skeleton/src/db/store.ts`)

```ts
function createDocStore(deps: { db: DB; registry: DataValidator }): DocStore
interface DocStore {
  createDoc(input?: { id?: string; title?: string }): Promise<Doc>
  getDoc(id: string): Promise<Doc | null>
  listDocs(options?: { limit?: number }): Promise<DocSummary[]>
  renameDoc(id: string, title: string): Promise<Doc | null>
  submitOps(docId: string, submission: Submission, options?: SubmitOptions): Promise<SubmitResult>
  getOpsSince(docId: string, seq: number, options?: { limit?: number }): Promise<Applied[]>
}
interface SubmitOptions {
  turnId?: string | null                               // stored on the log row
  guard?: (tx: DbTx, doc: Doc) => Promise<void>        // runs inside the transaction; throw to refuse the write
}
```

One transaction: `SELECT ... FOR UPDATE` on the document row (`DocNotFoundError` if it is missing); run `guard`;
if `(doc_id, op_id)` exists return the stored row (`duplicate: true`); else `applyOps`, update `blocks`/`seq`,
insert the `doc_ops` row with `ops` and `rejected`. It follows the same rules as the pure `commitSubmission`.

## Data Models

### Model 1: Tables (`skeleton/src/db/schema/documents.ts`)

```
documents (id, title, blocks jsonb, seq int, created_at, updated_at)
doc_ops   (doc_id, seq, op_id unique per doc, actor, ops jsonb, rejected jsonb, turn_id null, created_at)
```

The primary key of `doc_ops` is `(doc_id, seq)`, with a unique index on `(doc_id, op_id)`.

### Model 2: Validation

Custom block `data` is the zod output of the block's `schema`. Text blocks hold `{ text: InlineContent[], level? }`.
Ids are nanoids minted in JS; the `ghost-` prefix is reserved.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: One bad operation never blocks its siblings

For any Document and any Submission in which some Ops are made invalid (bad data, unknown type, ghost id, duplicate id), the Ops that are not invalid are applied exactly as they would be by the same Submission with the invalid Ops removed, and no invalid or default-filled data is stored.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4**

### Property 2: A ghost id is never stored

For any sequence of Submissions from any actor, including Ops that carry ids starting with `ghost-`, no Block id in the resulting Document starts with `ghost-`.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 3: The person's edit always lands

For any Document and any human update or remove Op on an existing Block, with any `expectedV`, the Op is accepted and the Block afterwards holds the human's data (or is gone), with `v` increased by 1 and `by` set to `human`; for any human insert after a missing anchor, the Block is appended at the end.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 4: The agent cannot overwrite a version it has not seen

For any Document and any agent update or remove Op, the Op is accepted if and only if its `expectedV` equals the Block's current `v`; when it is rejected, the Block is unchanged and the rejection carries reason `conflict` and the current Block.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 5: A repeated submission changes nothing

For any Document and any sequence of Submissions with any earlier Submission retried (same `opId`), the retry returns the stored result and leaves the Document and the Op_Log unchanged, and the final state equals the state reached with each Submission applied once.

**Validates: Requirements 5.1, 5.3**

### Property 6: Block ids stay unique

For any sequence of Submissions from any actors, every Block id in the resulting Document appears exactly once.

**Validates: Requirements 6.1, 6.2**

### Property 7: Replay from any point converges

For any Op_Log produced by a sequence of Submissions, any split point k and any duplication or reordering of the entries after k, replaying them onto the Document at k yields the same Document as replaying the whole log onto the empty Document.

**Validates: Requirements 7.1, 7.2, 7.3**

## Error Handling

### Error Scenario 1: Invalid custom data

**Condition**: zod parse of an insert or update fails.
**Response**: Reject that Op only (`invalid-data`, the zod message); siblings proceed.
**Recovery**: The agent receives the message in the tool result and resends a valid block in the same turn.

### Error Scenario 2: Conflict

**Condition**: Agent `expectedV` differs from the Block's `v`.
**Response**: Reject with `conflict` and the current Block.
**Recovery**: The agent keeps the person's version and says so ("Kept your price: € 520") or updates with the new `v`.

### Error Scenario 3: Duplicate submission

**Condition**: `opId` already in `doc_ops`.
**Response**: Return the stored Applied_Entry and rejections, `duplicate: true`; no write.

### Error Scenario 4: Malformed op or unknown document

**Condition**: An op fails `opSchema`, or `submitOps` names a document that does not exist.
**Response**: The op is rejected with `invalid-op` (siblings proceed); an unknown document throws `DocNotFoundError`
and nothing is written.

## Testing Strategy

### Unit Testing Approach

Vitest examples next to the code: each rejection reason, insert at top (`after: null`), move to the top, a human
insert after a missing anchor (`skeleton/src/doc/ops.test.ts`, `skeleton/src/doc/edge-cases.test.ts`), and
`submitOps` on in-memory PGlite (one transaction, duplicate `opId`, many concurrent submissions serialised by the row
lock, the `jsonb` round trip of a Document) in `skeleton/src/db/store.test.ts`.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0 with vitest, `numRuns` 300. Arbitraries for Documents, Ops and
Submissions live in `skeleton/src/doc/test-support/arbitraries.ts` and use a small test registry (a text block and two custom
blocks with zod schemas). Each property is one test, tagged `// Feature: document-ops, Property N: <title>`:
Properties 1 to 6 in `skeleton/src/doc/ops.property.test.ts` (Property 5 over the pure `commitSubmission`) and
Property 7 in `skeleton/src/doc/replay.property.test.ts`. The store's own idempotence and transaction are covered by
integration tests on in-memory PGlite.
