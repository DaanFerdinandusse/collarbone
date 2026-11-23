# Implementation Plan: editing-together

## Overview

Pure diff first, then the pure session reducer with its model-based properties, then the React hook and the
BlockNote bridge (locks, programmatic writes, caret preservation). Depends on `document-ops` tasks 1 to 3.

## Tasks

- [ ] 1. Diff
  - [ ] 1.1 Implement `diffDocs` and `normalizeEditorDefaults` in `skeleton/src/doc/diff.ts`
    - _Requirements: 3.1, 4.1, 4.3_
  - [ ] 1.2 Write property test for diffing a document against itself yields no operations in `skeleton/src/doc/diff.property.test.ts`
    - **Property 3: Diffing a document against itself yields no operations**
    - **Validates: Requirements 3.1, 3.2**
  - [ ] 1.3 Write property test for applying a diff reproduces the target document in `skeleton/src/doc/diff.property.test.ts`
    - **Property 4: Applying a diff reproduces the target document**
    - **Validates: Requirements 4.1, 4.3**

- [ ] 2. Client sync state (pure)
  - [ ] 2.1 Implement the pure client sync state (`createClientSync`, `editLocal`, `takeFlush`, `receive` by seq with dirty skip, `rebase`, retry with the same opId) in `skeleton/src/doc/client-sync.ts`
    - _Requirements: 1.1, 1.2, 1.3, 5.1, 5.2_
  - [ ] 2.2 Write the model-based test support (in-memory server from `commitSubmission`, delivery scheduler) in `skeleton/src/doc/test-support/`
    - _Requirements: 1.1, 2.1_
  - [ ] 2.3 Write property test for client and server converge under any interleaving in `skeleton/src/doc/client-sync.property.test.ts`
    - **Property 1: Client and server converge under any interleaving**
    - **Validates: Requirements 1.1, 1.2, 1.3**
  - [ ] 2.4 Write property test for a value the person set survives until the person or an agent that read it changes it in `skeleton/src/doc/editing.property.test.ts`
    - **Property 2: A value the person set survives until the person or an agent that read it changes it**
    - **Validates: Requirements 2.1, 2.2**
  - [ ] 2.5 Write property test for a dirty block is never overwritten on the client in `skeleton/src/doc/client-sync.property.test.ts`
    - **Property 5: A dirty block is never overwritten on the client**
    - **Validates: Requirements 5.1, 5.2**

- [ ] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Client hook and editor bridge
  - [ ] 4.1 Implement `useDocumentSession` (debounce 400 ms, flush on blur, visibility change and before a turn, `POST /api/docs/[docId]/ops`) in `skeleton/src/client/use-document-session.ts`
    - _Requirements: 4.2, 1.3_
  - [ ] 4.2 Implement the lock transaction filter and the "Agent is writing" chip in `skeleton/src/editor/lock-plugin.ts`
    - _Requirements: 6.1, 6.2, 6.3_
  - [ ] 4.3 Implement `withProgrammaticWrite` with caret and scroll preservation in `skeleton/src/editor/programmatic.ts`
    - _Requirements: 3.2, 5.3_
  - [ ] 4.4 Write unit tests for debounce and flush triggers with fake timers in `skeleton/src/client/use-document-session.test.ts`
    - _Requirements: 4.2_
  - [ ] 4.5 Write unit tests for locks and programmatic writes in a headless editor in `skeleton/src/editor/lock-plugin.test.ts`
    - _Requirements: 6.1, 6.2, 6.3, 3.2_
  - [ ] 4.6 Make the agent tell the person when it kept their version (tool result text plus the system prompt rule) in `skeleton/src/agent/tools.ts`
    - _Requirements: 2.2, 2.3_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100.
- Each property test starts with `// Feature: editing-together, Property N: <title>`, copied from design.md.
- Caret and scroll preservation (5.3) is also checked end to end in `apps/travel/e2e` (travel-itinerary task 6).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "4.1", "4.2", "4.3", "4.6"] },
    { "id": 2, "tasks": ["1.3", "2.3", "4.4", "4.5"] },
    { "id": 3, "tasks": ["2.4"] },
    { "id": 4, "tasks": ["2.5"] }
  ]
}
```
