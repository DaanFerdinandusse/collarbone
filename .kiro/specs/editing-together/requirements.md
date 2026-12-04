# Requirements Document

## Introduction

The person edits the document while the agent is still writing it. The editor stays editable during a turn;
only the block the agent is writing is locked. Human edits become operations by diffing the editor against a
baseline; agent operations arrive on the stream and are applied by block id. The person's edit always wins, and
the agent is told. This spec guards promises 3, 4 and 8 (`docs/architecture.md`, sections 1 and 7). Code lives in
`skeleton/src/doc` (diff), `skeleton/src/client` (document session) and `skeleton/src/editor` (BlockNote bridge).

Out of scope, and never to be claimed: character-level merging inside one paragraph, several people at once,
presence of other people, offline editing, shared undo.

## Glossary

- **Document_Session**: `useDocumentSession` in `skeleton/src/client` with its engine `createDocumentSync`, built on the pure client sync state in `skeleton/src/doc/client-sync.ts`; it holds the client Document, sends human Submissions and applies incoming Applied_Entries.
- **Editor_Bridge**: The BlockNote integration in `skeleton/src/editor`: schema from the registry, ghosts, locks, human-op capture.
- **Human_Op_Capture**: The pure `diffDocs(baseline, current)` in `skeleton/src/doc/diff.ts`, the editor mapping that normalises BlockNote's default-filled props (`skeleton/src/editor/mapping.ts`), and the debounce and flush logic that posts the ops.
- **Baseline**: The client's last known server state of the Document (`ClientSync.base`), used for diffing.
- **Dirty_Block**: A Block with unsent or in-flight human edits.
- **Locked_Block**: A ghost, or an existing Block named by an `update_block` or `remove_block` call from the call until its result.
- **Programmatic_Write**: An editor change made by Collarbone itself (agent op, reconcile), applied in one transaction marked `PROGRAMMATIC_META`.
- **Document_Store**: `submitOps` on the server (spec `document-ops`).
- **Agent_Runtime**: The durable agent run (spec `durable-agent-stream`).

## Requirements

### Requirement 1

**User Story:** As a person, I want my copy of the document to end up exactly like the server's, whatever order the agent's and my changes arrive in, so that a reconnect never loses or doubles content.

#### Acceptance Criteria

1. WHEN all Applied_Entries and all human Submissions have been delivered, in any interleaving, with duplicates or after a reload, THE Document_Session SHALL hold a Document equal to the Document_Store's Document.
2. WHEN the stream reconnects, THE Document_Session SHALL load the stored Document and apply only Applied_Entries with a `seq` above the loaded `seq`.
3. WHEN a human Submission is retried after a network error, THE Document_Session SHALL resend the same `opId`.

### Requirement 2

**User Story:** As a person, I want a value I set to stay until I change it again or the agent changes it after reading my version, so that the agent never silently overwrites my edit.

#### Acceptance Criteria

1. WHEN the person sets a value in a Block, THE Document_Store SHALL keep that value until a later human Op on that Block or an agent Op whose `expectedV` equals the Block's revision after the person's change.
2. WHEN THE Document_Store rejects an agent Op because of the person's change, THE Agent_Runtime SHALL return the person's current Block in the tool result.
3. WHEN the agent's change to a Block is rejected because of the person's change, THE Agent_Runtime SHALL let the agent tell the person in one short line that it kept their version.
4. WHEN the agent updates a Block in which the person changed a field since the agent's turn began, THE Agent_Runtime SHALL keep the person's value of that field and apply the rest of the agent's update, also when the agent has read the Block since the person's change.
5. IF the agent's update of such a Block changes nothing but fields the person changed, or the agent removes such a Block, THEN THE Agent_Runtime SHALL reject it as a conflict and return the person's current Block.

Criteria 4 and 5 come from a second real failure, seen with a real model: the person retitled a card during a run, the agent read the document again, and its full replacement of that card put the old title back.

### Requirement 3

**User Story:** As a person, I want an unchanged document to produce no operations, so that saving never rewrites what I did not touch.

#### Acceptance Criteria

1. WHEN the editor Document equals the Baseline after BlockNote default-filled props are normalised, THE Human_Op_Capture SHALL produce no Ops.
2. WHEN a Programmatic_Write changes the editor, THE Human_Op_Capture SHALL produce no human Ops for that change.

### Requirement 4

**User Story:** As a developer, I want the diff to describe exactly the person's change, so that the server applies what the person did and nothing else.

#### Acceptance Criteria

1. FOR ALL Baselines and editor Documents, applying `diffDocs(baseline, current)` to the Baseline SHALL produce a Document with the same block ids, order, types and data as the editor Document (round trip).
2. WHEN the person edits, THE Human_Op_Capture SHALL post Ops after 400 ms without further edits, and immediately on blur, on visibility change and before a turn starts.
3. THE Human_Op_Capture SHALL address every Op by block id and never send a whole-document snapshot.

### Requirement 5

**User Story:** As a person typing in a block, I want an agent change to that block to wait until my edit has settled, so that my caret and text are never disturbed.

#### Acceptance Criteria

1. WHILE a Block is a Dirty_Block, THE Document_Session SHALL leave that Block unchanged in the editor when an Applied_Entry for it arrives.
2. WHEN the pending human Op for a Dirty_Block settles, THE Document_Session SHALL replace the Block with the Document_Store's version.
3. WHEN a Programmatic_Write changes the editor, THE Editor_Bridge SHALL keep the caret position and the scroll position of the person.

### Requirement 6

**User Story:** As a person, I want only the block the agent is writing to be locked, so that I can fix any other block while the agent keeps writing.

#### Acceptance Criteria

1. WHILE a Block is a Locked_Block, THE Editor_Bridge SHALL reject user input to that Block and render it without `edit`, with a colored margin marker and an "Agent is writing" chip.
2. WHILE a turn runs, THE Editor_Bridge SHALL keep every Block that is not a Locked_Block editable.
3. WHEN the tool call that locked a Block returns a result or an error, or the stream ends, THE Editor_Bridge SHALL unlock that Block.
