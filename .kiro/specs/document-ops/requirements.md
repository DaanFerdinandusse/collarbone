# Requirements Document

## Introduction

The document core is the pure heart of Collarbone: a document is a flat, ordered list of blocks, and every change
from the agent or the person is an operation addressed by block id. `applyOps` decides, op by op, what is accepted;
`replay` brings a client copy up to date from the operation log. This spec guards promises 2, 3, 5 and 8 of the
contract (`docs/architecture.md`, sections 1 and 4). The code lives in `skeleton/src/doc` (pure, no React, no I/O)
and the transactional store in `skeleton/src/db`.

## Glossary

- **Doc_Core**: The pure functions `applyOps(doc, submission, registry)` and `replay(doc, applied[])` in `skeleton/src/doc`.
- **Document**: `{ id, title, blocks, seq }`; `blocks` is a flat ordered list; `seq` is the last applied log entry.
- **Block**: `{ id, type, data, v, by }`; `v` is the block's revision; `by` is the actor of the last accepted change.
- **Op**: One of `insert`, `update`, `remove`, `move`, addressed by block id.
- **Submission**: `{ opId, actor, ops }` sent by the agent or the person; `opId` identifies it for retries.
- **Applied_Entry**: `{ seq, opId, actor, ops }`, one row of the Op_Log, also carried on the stream.
- **Op_Log**: The ordered list of Applied_Entries stored per Document (table `doc_ops`).
- **Block_Registry**: The registered block definitions, each with a zod `schema`.
- **Ghost_Id**: A block id starting with `ghost-`; reserved for client-only placeholders.
- **Document_Store**: `createDocStore({ db, registry })` in `skeleton/src/db/store.ts`; its `submitOps(docId, submission, options?)` runs Doc_Core inside one transaction.
- **Outline**: A text with one line per block (id, type, revision, author when the person, a short preview), returned to the agent when an anchor or a block is missing.

## Requirements

### Requirement 1

**User Story:** As a person working with the agent, I want one malformed block from the agent to be rejected on its own, so that the rest of the agent's work still lands.

#### Acceptance Criteria

1. WHEN a Submission contains an Op that fails validation, THE Doc_Core SHALL reject that Op and apply every other valid Op of the same Submission.
2. WHEN THE Doc_Core rejects an Op, THE Doc_Core SHALL report the Op's index, a reason code and, for conflicts, the current Block in `rejected`.
3. IF the data of a custom block fails the block's zod schema, THEN THE Doc_Core SHALL reject that Op and store no data for it, neither the invalid data nor a default-filled stand-in.
4. IF an Op names a block type that is absent from the Block_Registry, THEN THE Doc_Core SHALL reject that Op.

### Requirement 2

**User Story:** As a person, I want placeholder blocks that only exist while the agent streams to never be saved, so that my document never contains an empty stand-in.

#### Acceptance Criteria

1. IF an insert Op carries a Ghost_Id, THEN THE Doc_Core SHALL reject that Op for every actor.
2. THE Doc_Core SHALL keep every stored Block id free of the `ghost-` prefix.
3. IF an update, remove or move Op names a Ghost_Id, THEN THE Doc_Core SHALL reject that Op.

### Requirement 3

**User Story:** As a person, I want my edits to be accepted whenever the block exists, so that my typing is never dropped.

#### Acceptance Criteria

1. WHEN a human update or remove Op names an existing Block, THE Doc_Core SHALL accept the Op whatever its `expectedV`.
2. WHEN a human insert Op names an anchor id that is absent from the Document, THE Doc_Core SHALL insert the Block at the end of the Document.
3. WHEN THE Doc_Core accepts an Op that changes a Block, THE Doc_Core SHALL set the Block's `v` to the previous `v` plus 1 and its `by` to the Submission's actor.

### Requirement 4

**User Story:** As a person, I want the agent to be unable to overwrite a version of a block it has not seen, so that the agent never silently overwrites my edit.

#### Acceptance Criteria

1. WHEN an agent update or remove Op carries an `expectedV` equal to the Block's `v`, THE Doc_Core SHALL accept the Op.
2. IF an agent update or remove Op carries an `expectedV` different from the Block's `v`, or no `expectedV`, THEN THE Doc_Core SHALL reject the Op with reason `conflict` and the current Block.
3. IF an agent insert Op names an anchor id that is absent from the Document, THEN THE Doc_Core SHALL reject the Op with reason `anchor-missing` and the Outline.

### Requirement 5

**User Story:** As a person, I want a retried or replayed submission to change nothing, so that a reload or a retried step never duplicates content.

#### Acceptance Criteria

1. WHEN a Submission arrives whose `opId` is already in the Op_Log, THE Doc_Core SHALL return the stored result and leave the Document unchanged.
2. WHEN THE Document_Store applies a new Submission, THE Document_Store SHALL append exactly one Applied_Entry with `seq` equal to the previous `seq` plus 1.
3. THE Doc_Core SHALL return equal results for equal inputs (deterministic, no clock and no random source inside `applyOps`).

### Requirement 6

**User Story:** As a developer, I want block ids to stay unique, so that every operation addresses exactly one block.

#### Acceptance Criteria

1. IF an insert Op carries an id that already exists in the Document, THEN THE Doc_Core SHALL reject that Op.
2. THE Doc_Core SHALL keep every Block id in a Document unique after any sequence of Submissions.

### Requirement 7

**User Story:** As a person who reloads mid-stream, I want the client to replay the log to exactly the server's document, so that nothing is lost or doubled.

#### Acceptance Criteria

1. WHEN replay receives an Applied_Entry whose `seq` is less than or equal to the Document's `seq`, THE Doc_Core SHALL skip that entry.
2. WHEN replay receives Applied_Entries with a `seq` greater than the Document's `seq`, THE Doc_Core SHALL apply them in `seq` order and set the Document's `seq` to the last applied `seq`.
3. FOR ALL Op_Logs and every split point k, replaying the entries after k onto the Document at k, with any entries repeated, SHALL produce the same Document as replaying the whole Op_Log onto the empty Document.

### Requirement 8

**User Story:** As a developer, I want every submission to be applied atomically against the stored document, so that two concurrent submissions never interleave.

#### Acceptance Criteria

1. WHEN THE Document_Store receives a Submission, THE Document_Store SHALL lock the document row, run `applyOps`, write the new blocks and `seq` and insert the Op_Log row in one transaction.
2. FOR ALL stored Documents, writing the Document to `jsonb` and reading it back SHALL produce an equal Document (round trip).
3. WHERE `DATABASE_URL` is unset, THE Document_Store SHALL use PGlite with the same schema and the same transaction semantics.
