# Implementation Plan: travel-itinerary

## Overview

App shell first (package, config, theme, routes), then the nine blocks, then the attachment flow and the mock
script, then the end-to-end tests. Every block is checked by the shared block contract and PDF properties; this
spec has no property tests of its own.

## Tasks

- [ ] 1. App shell
  - [ ] 1.1 Create `apps/travel/package.json`, `next.config.ts`, `vercel.json`, `instrumentation.ts` and `tsconfig.json`
    - _Requirements: 9.2_
  - [ ] 1.2 Add the one-line route and page re-exports in `apps/travel/app/`
    - _Requirements: 9.2_
  - [ ] 1.3 Write `apps/travel/theme.css` (document roles and fonts only)
    - _Requirements: 9.3_
  - [ ] 1.4 Write the shared field shapes in `apps/travel/blocks/fields.ts`
    - _Requirements: 4.2, 5.1, 6.1_

- [ ] 2. Blocks
  - [ ] 2.1 Build the `cover` block in `apps/travel/blocks/cover.tsx`
    - _Requirements: 1.1, 1.3_
  - [ ] 2.2 Build the `statStrip` block in `apps/travel/blocks/stat-strip.tsx`
    - _Requirements: 2.1, 2.2_
  - [ ] 2.3 Build the `dayHeader` block in `apps/travel/blocks/day-header.tsx`
    - _Requirements: 3.1, 3.2_
  - [ ] 2.4 Build the `activity` block in `apps/travel/blocks/activity.tsx`
    - _Requirements: 4.1, 4.4_
  - [ ] 2.5 Build the `stay` block in `apps/travel/blocks/stay-card.tsx`
    - _Requirements: 4.2, 4.4_
  - [ ] 2.6 Build the `transport` block in `apps/travel/blocks/transport.tsx`
    - _Requirements: 4.3, 4.4_
  - [ ] 2.7 Build the `gallery` block in `apps/travel/blocks/gallery.tsx`
    - _Requirements: 5.1, 5.2_
  - [ ] 2.8 Build the `priceTable` block in `apps/travel/blocks/price-table.tsx`
    - _Requirements: 6.1, 6.2, 6.3_
  - [ ] 2.9 Build the `note` block in `apps/travel/blocks/note.tsx`
    - _Requirements: 5.3_
  - [ ] 2.10 Register the nine blocks and the agent role and instructions in `apps/travel/collarbone.config.ts`
    - _Requirements: 1.2, 3.3, 7.4, 7.5, 8.1, 8.2, 8.3, 9.1_
  - [ ] 2.11 Write unit tests for the config and the price total in `apps/travel/collarbone.config.test.ts`
    - _Requirements: 6.2, 8.1, 9.1_

- [ ] 3. Checkpoint - Ensure all tests pass, including `pnpm test:blocks` and `pnpm test:pdf` over the travel blocks
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 9.4_

- [ ] 4. Supplier PDF attachments (skeleton, generic for every app)
  - [ ] 4.1 Implement upload, size and type checks and the attachment tile in the composer in `skeleton/src/ui/composer-attachments.tsx`
    - _Requirements: 7.1, 7.2_
  - [ ] 4.2 Implement the files route and turn file ids into model file parts inside the turn's load step in `skeleton/src/agent/steps.ts`
    - _Requirements: 7.1, 7.3_

- [ ] 5. Mock script
  - [ ] 5.1 Write the `travel-demo` mock script and the supplier PDF fixture in `apps/travel/mock/travel-demo.ts` and `apps/travel/e2e/fixtures/supplier-quote.pdf`
    - _Requirements: 10.1_

- [ ] 6. End to end (`pnpm test:e2e`)
  - [ ] 6.1 Write the reload, close-tab and offline scenarios in `apps/travel/e2e/reliability.spec.ts`
    - _Requirements: 10.2_
  - [ ] 6.2 Write the edit-while-streaming scenario (day-two price kept, "Kept your price" line, caret kept) in `apps/travel/e2e/editing.spec.ts`
    - _Requirements: 8.2, 10.2_
  - [ ] 6.3 Write the Desktop, Mobile and PDF parity scenario and the refused attachment in `apps/travel/e2e/views.spec.ts`
    - _Requirements: 7.2, 10.2_

- [ ] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- This spec has no property tests of its own; the shared `block-contract` and `pdf-pagination` properties cover the travel blocks.
- `git status skeleton/` must stay clean for tasks 1, 2, 5 and 6. Task 4 is skeleton work, done with `COLLARBONE_EDIT_SKELETON=1`.
- Each block is one file; there is no test file per block.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.3", "1.4", "4.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8", "2.9", "4.2"] },
    { "id": 2, "tasks": ["2.10", "5.1"] },
    { "id": 3, "tasks": ["2.11", "6.1", "6.2", "6.3"] }
  ]
}
```
