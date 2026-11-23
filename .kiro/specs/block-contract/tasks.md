# Implementation Plan: block-contract

## Overview

`defineBlock` and the registry first, then the derived artifacts, then the generic Contract_Runner with its four
properties. After this, a new block is tested the moment it is registered.

## Tasks

- [ ] 1. Block definition and registry
  - [ ] 1.1 Implement `defineBlock`, `defineApp` and the `BlockDefinition` type in `skeleton/src/blocks/define-block.ts` and `define-app.ts`
    - _Requirements: 1.1_
  - [ ] 1.2 Implement `createRegistry` (validation, duplicate and ghost types, built-in text blocks) in `skeleton/src/blocks/registry.ts`
    - _Requirements: 1.1, 1.2_
  - [ ] 1.3 Write unit tests for registry validation in `skeleton/src/blocks/registry.test.ts`
    - _Requirements: 1.1, 1.2_

- [ ] 2. Derived artifacts
  - [ ] 2.1 Derive the `write_blocks` input schema (discriminated union on `type`) and the agent catalog text in `skeleton/src/blocks/derive-agent.ts`
    - _Requirements: 5.1, 5.2, 5.3_
  - [ ] 2.2 Derive the BlockNote block specs (one string prop `data`) and the insert menu in `skeleton/src/editor/schema.ts`
    - _Requirements: 5.1_
  - [ ] 2.3 Implement the read and print renderer with the keep-together and keep-with-next wrappers in `skeleton/src/print/renderer.tsx`
    - _Requirements: 6.1, 6.2, 6.4, 4.2_
  - [ ] 2.4 Write unit tests for the derived tool schema and catalog in `skeleton/src/blocks/derive-agent.test.ts`
    - _Requirements: 5.2, 5.3_

- [ ] 3. Contract_Runner without a browser
  - [ ] 3.1 Implement schema-derived arbitraries and Stored_Form helpers in `skeleton/src/blocks/contract/arbitraries.ts`
    - _Requirements: 1.3, 1.4, 2.2_
  - [ ] 3.2 Write property test for every fixture satisfies its schema and survives storage
    - **Property 1: Every fixture satisfies its schema and survives storage**
    - **Validates: Requirements 1.3, 1.4**

- [ ] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Contract_Runner in a browser (`pnpm test:blocks`)
  - [ ] 5.1 Implement the harness and measurements (`harness.ts`, `measure.ts`) in `skeleton/src/blocks/contract/`
    - _Requirements: 2.1, 2.3, 3.1, 4.1_
  - [ ] 5.2 Add the `test:blocks` script and its Playwright/vitest browser config at the repository root
    - _Requirements: 2.1_
  - [ ] 5.3 Write property test for no block overflows its container at any width
    - **Property 2: No block overflows its container at any width**
    - **Validates: Requirements 2.1, 2.2, 2.3**
  - [ ] 5.4 Write property test for read and print never show placeholders or empty fields
    - **Property 3: Read and print never show placeholders or empty fields**
    - **Validates: Requirements 3.1, 3.2, 3.3**
  - [ ] 5.5 Write property test for desktop, mobile and print show the same text
    - **Property 4: Desktop, mobile and print show the same text**
    - **Validates: Requirements 4.1, 4.2**
  - [ ] 5.6 Feed every `keepTogether` block's fixtures into the `pdf-pagination` document generator in `skeleton/src/blocks/contract/pdf-feed.ts`
    - _Requirements: 6.3_

- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100.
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
    { "id": 4, "tasks": ["5.3", "5.4", "5.5", "5.6"] }
  ]
}
```
