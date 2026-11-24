# Implementation Plan: travel-itinerary

## Overview

App shell first (package, scaffold, config, theme, routes), then the nine blocks and their helpers, then the
attachment flow and the mock script, then the end-to-end tests. Every block is checked by the shared block contract
and PDF properties; this spec has no property tests of its own.

## Tasks

- [x] 1. App shell
  - [x] 1.1 Create `apps/travel/package.json` (package `travel`), `next.config.ts`, `postcss.config.mjs`, `vercel.json`, `instrumentation.ts`, `tsconfig.json`, `collarbone.server.ts` and `.env.example`
    - _Requirements: 9.2_
  - [x] 1.2 Add the route and page files in `apps/travel/app/`: one-line API re-exports from `collarbone.server.ts`, the read and print pages and the PDF route through `createPrintApi(app)`, the home page with its `create` server action, the workspace page with its client wrapper `app/w/[docId]/app-workspace.tsx`, and `app/layout.tsx` with the four font faces and the stylesheet order
    - _Requirements: 9.2_
  - [x] 1.3 Write `apps/travel/theme.css` (document roles and fonts only)
    - _Requirements: 9.3_
  - [x] 1.4 Write the shared field shapes and formatters in `apps/travel/blocks/fields.ts`, the photo library manifest in `apps/travel/blocks/photos.ts` with the photos in `apps/travel/public/photos/`, and the shared render parts (`MetaLine`, `facts`, `editOnly`, `overlay`, `DateField`, `ChoiceField`) in `apps/travel/blocks/meta.tsx`
    - _Requirements: 1.1, 4.1, 4.2, 5.1, 6.1_

- [x] 2. Blocks
  - [x] 2.1 Build the `cover` block in `apps/travel/blocks/cover.tsx`
    - _Requirements: 1.1, 1.3_
  - [x] 2.2 Build the `statStrip` block in `apps/travel/blocks/stat-strip.tsx`
    - _Requirements: 2.1, 2.2_
  - [x] 2.3 Build the `dayHeader` block in `apps/travel/blocks/day-header.tsx`
    - _Requirements: 3.1, 3.2_
  - [x] 2.4 Build the `activity` block in `apps/travel/blocks/activity.tsx`
    - _Requirements: 4.1, 4.4_
  - [x] 2.5 Build the `stay` block in `apps/travel/blocks/stay-card.tsx`
    - _Requirements: 4.2, 4.4_
  - [x] 2.6 Build the `transport` block in `apps/travel/blocks/transport.tsx`
    - _Requirements: 4.3, 4.4_
  - [x] 2.7 Build the `gallery` block in `apps/travel/blocks/gallery.tsx`
    - _Requirements: 5.1, 5.2_
  - [x] 2.8 Build the `priceTable` block in `apps/travel/blocks/price-table.tsx`
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 2.9 Build the `note` block in `apps/travel/blocks/note.tsx`
    - _Requirements: 5.3_
  - [x] 2.10 Register the nine blocks and the agent role, instructions and starters in `apps/travel/collarbone.config.ts`
    - _Requirements: 1.2, 3.3, 7.4, 7.5, 8.1, 8.2, 8.3, 9.1_
  - [x] 2.11 Write unit tests for the config, the fixtures in every mode, the price total and photo fields in `apps/travel/collarbone.config.test.ts`, and for the photo library in `apps/travel/blocks/photos.test.ts`
    - _Requirements: 6.2, 8.1, 9.1_

- [x] 3. Checkpoint - Ensure all tests pass, including `pnpm test:blocks` and `pnpm test:pdf` over the travel blocks
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 9.4_

- [x] 4. Supplier PDF attachments (skeleton, generic for every app)
  - [x] 4.1 Implement upload, size and type checks, the refusal notice and the attachment tiles in `skeleton/src/ui/chat/attachments.ts` and `skeleton/src/ui/chat/composer.tsx`
    - _Requirements: 7.1, 7.2_
  - [x] 4.2 Implement the files routes (413, 415) in `skeleton/src/agent/routes.ts`, attachments as `collarbone-file:` URLs in the model history in `skeleton/src/agent/messages.ts`, and the bytes loaded inside the model step in `skeleton/src/agent/registry-model.ts`
    - _Requirements: 7.1, 7.3_

- [x] 5. Mock script
  - [x] 5.1 Write the `travel-demo` mock script (five-day itinerary, "make day 3 slower", a text answer, and the `TOOL_ERROR_MESSAGE` turn) in `apps/travel/mock/travel-demo.ts`, with its tests in `apps/travel/mock/travel-demo.test.ts`
    - _Requirements: 10.1_

- [ ] 6. End to end (`pnpm test:e2e`)
  - [x] 6.1 Write the nine runtime scenarios and the demo PDF check in `apps/travel/e2e/reliability.spec.ts`, with the shared helpers in `apps/travel/e2e/helpers.ts` and the server setup in `apps/travel/playwright.config.ts`
    - _Requirements: 10.2_
  - [x] 6.2 Write the editing scenarios (streaming, reload, edits while the agent writes, the kept-your-version conflict on the Pena Palace block, a locked block, fast typing, offline mid-turn) in `apps/travel/e2e/editing.spec.ts`
    - _Requirements: 8.2, 10.2_
  - [ ] 6.3 Write the Desktop, Mobile and PDF text parity scenario and the refused attachment in `apps/travel/e2e/views.spec.ts`
    - _Requirements: 7.2, 10.3_

- [ ] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- This spec has no property tests of its own; the shared `block-contract` and `pdf-pagination` properties cover the travel blocks.
- `git status skeleton/` must stay clean for tasks 1, 2, 5 and 6. Task 4 is skeleton work, done with `COLLARBONE_EDIT_SKELETON=1`.
- Each block is one file; there is no test file per block. `fields.ts`, `photos.ts` and `meta.tsx` are helper modules, not blocks.
- Retrying a failed turn from the chat (regenerate) is not implemented; reliability scenario 7 checks that a tool error is shown and the document is untouched.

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
