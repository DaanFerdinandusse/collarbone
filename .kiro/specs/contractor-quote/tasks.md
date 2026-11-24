# Implementation Plan: contractor-quote

## Tasks

- [x] 1. App shell
  - [x] 1.1 Generate `apps/quote` with `pnpm new:app quote`; set the four fonts in `app/layout.tsx`
    - _Requirements: 7.1, 7.3_
  - [x] 1.2 Write `apps/quote/theme.css` (document roles and fonts only)
    - _Requirements: 7.1, 7.2_
  - [x] 1.3 Write `blocks/fields.ts` and `blocks/meta.tsx`, and a unit test for the money arithmetic
    - _Requirements: 2.2, 4.2_
- [x] 2. Blocks
  - [x] 2.1 `cover` in `blocks/cover.tsx`
    - _Requirements: 1.1, 1.2_
  - [x] 2.2 `lineItems` in `blocks/line-items.tsx`
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x] 2.3 `schedule` in `blocks/schedule.tsx`
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 2.4 `totals` in `blocks/totals.tsx`
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 2.5 `terms` in `blocks/terms.tsx`
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 2.6 Remove the example `callout` block
- [x] 3. Agent and demo
  - [x] 3.1 `collarbone.config.ts`: role, instructions, starters, blocks
    - _Requirements: 1.3, 2.5, 4.4, 5.4, 6.1, 6.2, 6.3_
  - [x] 3.2 Mock script `mock/quote-demo.ts`
- [x] 4. Verify
  - [x] 4.1 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `APP=quote pnpm test:blocks`, `APP=quote pnpm test:pdf`
  - [x] 4.2 `git status skeleton/` prints nothing
