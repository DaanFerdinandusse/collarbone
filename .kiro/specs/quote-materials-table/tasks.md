# Implementation Plan: quote-materials-table

## Overview

The block file first, then its registration, the `totals` extension, the mock script, the verification suites and the
breaker. Each task is small enough for one session. The block is checked by the shared block contract and PDF
properties; this spec has no property tests of its own.

## Tasks

- [x] 1. The block
  - [x] 1.1 Build the `materialsTable` block in `apps/quote/blocks/materials-table.tsx`: schema, agent text, `typical`, `minimal` and `extreme` fixtures, `pdf.splitAt`, `skeleton.minHeight`, one render
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 7.3_

- [x] 2. Register and connect
  - [x] 2.1 Register `materialsTable` after `lineItems` in `apps/quote/collarbone.config.ts` and change the agent instructions about materials and totals
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.1_
  - [x] 2.2 Extend `subtotalOf` in `apps/quote/blocks/fields.ts` to include `materialsTable` lines, and add the cases to `apps/quote/blocks/fields.test.ts`
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 2.3 Add a `materialsTable` entry to `fixtureDoc` in `apps/quote/blocks/totals.tsx` (fixtures only; no change to its schema or render)
    - _Requirements: 5.4_

- [x] 3. Mock script
  - [x] 3.1 Write one `materialsTable` block between the labour `lineItems` block and the `schedule`, and mention materials in the closing line, in `apps/quote/mock/quote-demo.ts`
    - _Requirements: 7.5_

- [x] 4. Verify
  - [x] 4.1 Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `APP=quote pnpm test:blocks` and `APP=quote pnpm test:pdf`; fix the code, never the tests; confirm `git status skeleton/` prints nothing
    - _Requirements: 7.2, 7.4_
  - [x] 4.2 Run the breaker agent on `materialsTable`; it adds its worst-case content as extra fixtures in `apps/quote/blocks/materials-table.tsx`, then re-run `APP=quote pnpm test:blocks` and `APP=quote pnpm test:pdf`
    - _Requirements: 3.1, 3.3, 4.1, 7.4_

## Notes

- This spec has no property tests of its own; the shared `block-contract` and `pdf-pagination` properties cover the block.
- `git status skeleton/` must stay clean for every task.
- The block is one file; there is no test file per block. `fields.ts` is a helper module, not a block.
- Do not edit source files while a dev-server turn or an e2e run is in flight. No e2e test is part of this spec; the quote app has no e2e suite.
- Tasks 1.1, 2.1 and 2.3 touch different files and may run in either order, but 2.1 and 2.3 only typecheck once 1.1 and 2.2 exist.
- Task 4.2 is the only task that edits the block after 1.1, and only by adding fixtures.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.2"] },
    { "id": 1, "tasks": ["2.1", "2.3", "3.1"] },
    { "id": 2, "tasks": ["4.1"] },
    { "id": 3, "tasks": ["4.2"] }
  ]
}
```
