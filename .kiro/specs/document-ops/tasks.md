# Implementation Plan: document-ops

## Overview

Types first, then the pure `applyOps` with its seven properties, then `replay`, then the transactional store on
PGlite. Property tests are required tasks.

## Tasks

- [x] 1. Document types and test arbitraries
  - [x] 1.1 Define `Block`, `Doc`, `Op`, `Submission`, `Applied`, `Rejected`, `RejectReason`, `LogEntry`, `DataValidator` in `skeleton/src/doc/types.ts`
    - _Requirements: 1.2, 4.2, 4.3_
  - [x] 1.2 Write the fast-check arbitraries and a test registry in `skeleton/src/doc/test-support/arbitraries.ts` and `test-support/registry.ts`
    - _Requirements: 1.1, 7.3_

- [x] 2. Implement `applyOps`
  - [x] 2.1 Implement per-op acceptance, validation, ghost, uniqueness, revision and anchor rules in `skeleton/src/doc/ops.ts`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 5.3, 6.1, 6.2_
  - [x] 2.2 Write unit tests for each rejection reason in `skeleton/src/doc/ops.test.ts`
    - _Requirements: 1.2, 4.3_
  - [x] 2.3 Write property test for one bad operation never blocks its siblings in `skeleton/src/doc/ops.property.test.ts`
    - **Property 1: One bad operation never blocks its siblings**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4**
  - [x] 2.4 Write property test for a ghost id is never stored in `skeleton/src/doc/ops.property.test.ts`
    - **Property 2: A ghost id is never stored**
    - **Validates: Requirements 2.1, 2.2, 2.3**
  - [x] 2.5 Write property test for the person's edit always lands in `skeleton/src/doc/ops.property.test.ts`
    - **Property 3: The person's edit always lands**
    - **Validates: Requirements 3.1, 3.2, 3.3**
  - [x] 2.6 Write property test for the agent cannot overwrite a version it has not seen in `skeleton/src/doc/ops.property.test.ts`
    - **Property 4: The agent cannot overwrite a version it has not seen**
    - **Validates: Requirements 4.1, 4.2, 4.3**
  - [x] 2.7 Write property test for block ids stay unique in `skeleton/src/doc/ops.property.test.ts`
    - **Property 6: Block ids stay unique**
    - **Validates: Requirements 6.1, 6.2**
  - [x] 2.8 Implement the pure Op_Log `commitSubmission` (duplicate `opId` returns the stored result) in `skeleton/src/doc/ops.ts`
    - _Requirements: 5.1, 5.2_
  - [x] 2.9 Write property test for a repeated submission changes nothing, over `commitSubmission` in `skeleton/src/doc/ops.property.test.ts`
    - **Property 5: A repeated submission changes nothing**
    - **Validates: Requirements 5.1, 5.3**

- [x] 3. Implement `replay`
  - [x] 3.1 Implement `replay(doc, entries)` and `entriesAfterGap` in `skeleton/src/doc/replay.ts`
    - _Requirements: 7.1, 7.2_
  - [x] 3.2 Write property test for replay from any point converges in `skeleton/src/doc/replay.property.test.ts`
    - **Property 7: Replay from any point converges**
    - **Validates: Requirements 7.1, 7.2, 7.3**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Document_Store on Drizzle
  - [x] 5.1 Define `documents` and `doc_ops` in the Drizzle schema in `skeleton/src/db/schema/documents.ts`
    - _Requirements: 8.1, 8.2_
  - [x] 5.2 Implement `submitOps` (row lock, duplicate `opId`, `guard` option, one transaction) in `createDocStore` in `skeleton/src/db/store.ts`
    - _Requirements: 5.1, 5.2, 8.1, 8.3_
  - [x] 5.3 Write integration tests for the transaction, a duplicate `opId`, concurrent submissions and the `jsonb` round trip on in-memory PGlite in `skeleton/src/db/store.test.ts`
    - _Requirements: 5.1, 5.2, 8.1, 8.2, 8.3_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100 (these run 300).
- Each property test starts with `// Feature: document-ops, Property N: <title>`, copied from design.md.
- `applyOps` and `replay` stay pure: no clock, no random ids, no I/O.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "5.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.1"] },
    { "id": 3, "tasks": ["2.4", "2.8", "3.2"] },
    { "id": 4, "tasks": ["2.5", "5.2"] },
    { "id": 5, "tasks": ["2.6", "5.3"] },
    { "id": 6, "tasks": ["2.7"] },
    { "id": 7, "tasks": ["2.9"] }
  ]
}
```
