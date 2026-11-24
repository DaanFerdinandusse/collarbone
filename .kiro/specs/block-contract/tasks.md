# Implementation Plan: block-contract

## Overview

`defineBlock` and the registry first, then the derived artifacts, then the generic Contract_Runner with its four
properties. After this, a new block is tested the moment it is registered.

## Tasks

- [x] 1. Block definition and registry
  - [x] 1.1 Implement `defineBlock`, `defineApp` and the `BlockDefinition` type in `skeleton/src/blocks/define-block.ts` and `define-app.ts`
    - _Requirements: 1.1_
  - [x] 1.2 Implement `createRegistry` (validation, duplicate, reserved and ghost types, Fixture parse and storage checks, no `.catch()`, built-in text blocks from `text-blocks.ts`) in `skeleton/src/blocks/registry.ts`
    - _Requirements: 1.1, 1.2_
  - [x] 1.3 Write unit tests for registry validation in `skeleton/src/blocks/registry.test.ts`
    - _Requirements: 1.1, 1.2_

- [x] 2. Derived artifacts
  - [x] 2.1 Derive the tool input schemas (`toolInputSchemas`, `blockItemSchema`: a discriminated union on `type`) and the agent `catalog` in `skeleton/src/blocks/registry.ts`
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 2.2 Derive the BlockNote block specs (one string prop `data`) in `skeleton/src/editor/schema.tsx` and the insert menu in `skeleton/src/editor/menus.tsx`
    - _Requirements: 5.1_
  - [x] 2.3 Implement the read and print renderer `DocumentView` with the keep-together, keep-with-next and keep-group wrappers and the `splitAt` seams in `skeleton/src/print/document-view.tsx`
    - _Requirements: 6.1, 6.2, 6.4, 4.2_
  - [x] 2.4 Write unit tests for the derived tool schemas and catalog in `skeleton/src/blocks/registry.test.ts`
    - _Requirements: 5.2, 5.3_

- [x] 3. Contract_Runner without a browser
  - [x] 3.1 Implement the Fixture-seeded variant generators in `skeleton/src/blocks/contract/variants.ts`, the Stored_Form and emptiness helpers in `data.ts`, the text block Fixtures in `fixtures.ts` and the app targets in `targets.ts`
    - _Requirements: 1.3, 1.4, 2.2_
  - [x] 3.2 Write property test for every fixture satisfies its schema and survives storage in `skeleton/src/blocks/contract/schema.property.test.ts`
    - **Property 1: Every fixture satisfies its schema and survives storage**
    - **Validates: Requirements 1.3, 1.4**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Contract_Runner in a browser (`pnpm test:blocks`)
  - [x] 5.1 Implement the browser, rendering and measuring parts (`browser.ts`, `global-setup.ts`, `setup-file.ts`, `png.ts`, `render.ts`, `measure.ts`, `checks.ts`, `run.ts`) in `skeleton/src/blocks/contract/`
    - _Requirements: 2.1, 2.3, 3.1, 4.1_
  - [x] 5.2 Add the `test:blocks` script and `vitest.blocks.config.ts` (global Chromium setup, app alias) at the repository root
    - _Requirements: 2.1_
  - [x] 5.3 Write property test for no block overflows its container at any width in `skeleton/src/blocks/contract/overflow.property.test.ts`
    - **Property 2: No block overflows its container at any width**
    - **Validates: Requirements 2.1, 2.2, 2.3**
  - [x] 5.4 Write property test for read and print never show placeholders or empty fields in `skeleton/src/blocks/contract/placeholders.property.test.ts`
    - **Property 3: Read and print never show placeholders or empty fields**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**
  - [x] 5.5 Write property test for desktop, mobile and print show the same text in `skeleton/src/blocks/contract/parity.property.test.ts`
    - **Property 4: Desktop, mobile and print show the same text**
    - **Validates: Requirements 4.1, 4.2**
  - [x] 5.6 Feed every registered block's fixtures into the `pdf-pagination` document generator in `skeleton/src/print/pdf-case.ts`
    - _Requirements: 6.3_
  - [x] 5.7 Write the kit's own tests: the sample blocks keep every property and one block broken for each check fails with a report naming the block, the data and the element, in `skeleton/src/blocks/contract/kit.test.tsx` with `samples/`
    - _Requirements: 2.1, 3.1, 3.4, 3.5, 4.1_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs at least 100 generated cases over a registry (per block `max(30, ceil(100 / blocks))`, set by `CONTRACT_RUNS`).
- All four properties run in `pnpm test:blocks`, not in `pnpm test`.
- Each property test starts with `// Feature: block-contract, Property N: <title>`, copied from design.md.
- There is no test file per block: registering a block is enough for it to be tested.
- Property tests are `.ts` files (Kiro links only `.ts`), even when they render React.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "3.1"] },
    { "id": 2, "tasks": ["1.3", "2.1", "2.2", "2.3", "3.2"] },
    { "id": 3, "tasks": ["2.4", "5.1", "5.2"] },
    { "id": 4, "tasks": ["5.3", "5.4", "5.5", "5.6"] },
    { "id": 5, "tasks": ["5.7"] }
  ]
}
```
