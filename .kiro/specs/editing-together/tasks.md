# Implementation Plan: editing-together

## Overview

Pure diff first, then the pure session reducer with its model-based properties, then the React hook and the
BlockNote bridge (locks, programmatic writes, caret preservation). Depends on `document-ops` tasks 1 to 3.

## Tasks

- [x] 1. Diff
  - [x] 1.1 Implement `diffDocs` in `skeleton/src/doc/diff.ts`
    - _Requirements: 3.1, 4.1, 4.3_
  - [x] 1.2 Write property test for diffing a document against itself yields no operations in `skeleton/src/doc/diff.property.test.ts`
    - **Property 3: Diffing a document against itself yields no operations**
    - **Validates: Requirements 3.1, 3.2**
  - [x] 1.3 Write property test for applying a diff reproduces the target document in `skeleton/src/doc/diff.property.test.ts`
    - **Property 4: Applying a diff reproduces the target document**
    - **Validates: Requirements 4.1, 4.3**

- [x] 2. Client sync state (pure)
  - [x] 2.1 Implement the pure client sync state (`createClientSync`, `editLocal`, `takeFlush`, `receive` by seq with dirty skip, `rebase`, retry with the same opId) in `skeleton/src/doc/client-sync.ts`
    - _Requirements: 1.1, 1.2, 1.3, 5.1, 5.2_
  - [x] 2.2 Write the model-based test support (in-memory server from `commitSubmission`, delivery commands) in `skeleton/src/doc/client-sync.property.test.ts`, with the shared arbitraries in `skeleton/src/doc/test-support/`
    - _Requirements: 1.1, 2.1_
  - [x] 2.3 Write property test for client and server converge under any interleaving in `skeleton/src/doc/client-sync.property.test.ts`
    - **Property 1: Client and server converge under any interleaving**
    - **Validates: Requirements 1.1, 1.2, 1.3**
  - [x] 2.4 Write property test for a value the person set survives until the person or an agent that read it changes it in `skeleton/src/doc/editing.property.test.ts`
    - **Property 2: A value the person set survives until the person or an agent that read it changes it**
    - **Validates: Requirements 2.1, 2.2**
  - [x] 2.5 Write property test for a dirty block is never overwritten on the client in `skeleton/src/editor/dirty-block.property.test.ts` (headless editor through `applyToEditor`)
    - **Property 5: A dirty block is never overwritten on the client**
    - **Validates: Requirements 5.1, 5.2**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Client hook and editor bridge
  - [x] 4.1 Implement `createDocumentSync` (debounce 400 ms, resend with the same opId, catch-up on a seq gap) in `skeleton/src/client/document-sync.ts`, `documentIO` in `skeleton/src/client/document-io.ts`, and `useDocumentSession` (flush on a hidden tab, on `pagehide` and on blur; ghosts and locks from `agentWork` in `skeleton/src/client/agent-work.ts`) in `skeleton/src/client/use-document-session.ts`
    - _Requirements: 4.2, 1.3_
  - [x] 4.2 Implement the lock and flatness transaction filter, the ring and "Agent is writing" chip, and ghost widgets in `createWorkPlugin` in `skeleton/src/editor/work-plugin.ts`
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 4.3 Implement `applyToEditor` and `setWork` (one programmatic transaction, dirty blocks untouched) in `skeleton/src/editor/apply.ts`, and caret and scroll preservation in `skeleton/src/editor/viewport.ts` and `blocknote-editor.tsx`
    - _Requirements: 3.2, 5.3_
  - [x] 4.4 Write unit tests for debounce, retry, offline and catch-up with fake timers in `skeleton/src/client/document-sync.test.ts`
    - _Requirements: 4.2_
  - [x] 4.5 Write unit tests for locks, flatness and ghost widgets on an `EditorState` with the editor's schema in `skeleton/src/editor/work-plugin.test.ts`
    - _Requirements: 6.1, 6.2, 6.3, 3.2_
  - [x] 4.6 Make the agent tell the person when it kept their version (the conflict rejection carries the current block; the system prompt rule is in `skeleton/src/agent/prompt.ts`)
    - _Requirements: 2.2, 2.3_

  - [x] 4.7 Keep the fields the person changed during the agent's turn: `changed` on a person's update in `skeleton/src/doc/ops.ts`, `personChangedFields`, and the per-field rule in `planSubmission` (`skeleton/src/agent/doc-tools.ts`), fed by `documentToolStep` with the log since the turn's `startSeq`
    - _Requirements: 2.4, 2.5_
  - [x] 4.8 Write property test for the person's fields in `skeleton/src/agent/person-fields.property.test.ts`
    - **Property 6: A field the person changed during the agent's turn keeps the person's value**
    - **Validates: Requirements 2.4, 2.5**

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100.
- Each property test starts with `// Feature: editing-together, Property N: <title>`, copied from design.md.
- Caret and scroll preservation (5.3), locks and conflicts are also checked end to end in `apps/travel/e2e/editing.spec.ts`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "4.1", "4.2", "4.3", "4.6"] },
    { "id": 2, "tasks": ["1.3", "2.3", "4.4", "4.5", "4.7"] },
    { "id": 3, "tasks": ["2.4", "4.8"] },
    { "id": 4, "tasks": ["2.5"] }
  ]
}
```
