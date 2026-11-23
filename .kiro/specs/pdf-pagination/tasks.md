# Implementation Plan: pdf-pagination

## Overview

Print stylesheet and PDF function first, then the mupdf reader and the document generator, then the three
properties. Depends on `block-contract` tasks 1 and 2.3 (registry and read/print renderer).

## Tasks

- [ ] 1. Print page and PDF function
  - [ ] 1.1 Write the print stylesheet (`@page`, keep-together and keep-with-next wrappers, no trailing empty blocks) in `skeleton/src/print/print.css`
    - _Requirements: 1.1, 1.2, 2.2, 3.1_
  - [ ] 1.2 Implement `renderPdf` with puppeteer-core, `PDF_CHROME_PATH` and `@sparticuz/chromium` in `skeleton/src/print/pdf.ts`
    - _Requirements: 4.1, 4.2_
  - [ ] 1.3 Implement the PDF route handler (404, 503 without Chrome) in `skeleton/src/print/route.ts`
    - _Requirements: 4.1, 4.3_
  - [ ] 1.4 Write unit tests for the stylesheet rules and the route in `skeleton/src/print/route.test.ts`
    - _Requirements: 1.1, 4.3_

- [ ] 2. Test helpers
  - [ ] 2.1 Implement the mupdf PDF_Reader in `skeleton/src/testing/pdf.ts`
    - _Requirements: 2.1, 3.1, 3.2, 3.3_
  - [ ] 2.2 Implement the `PdfCase` arbitrary and the markers in `skeleton/src/print/pdf-case.ts`
    - _Requirements: 1.1, 1.2, 2.2_

- [ ] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Properties (`pnpm test:pdf`)
  - [ ] 4.1 Add the `test:pdf` script at the repository root
    - _Requirements: 4.1_
  - [ ] 4.2 Write property test for a keep-together block is never split across pages
    - **Property 1: A keep-together block is never split across pages**
    - **Validates: Requirements 1.1, 1.2, 1.3**
  - [ ] 4.3 Write property test for no page is blank
    - **Property 2: No page is blank**
    - **Validates: Requirements 2.1, 2.2**
  - [ ] 4.4 Write property test for nothing is painted outside the page
    - **Property 3: Nothing is painted outside the page**
    - **Validates: Requirements 3.1, 3.2, 3.3**

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100.
- Each property test starts with `// Feature: pdf-pagination, Property N: <title>`, copied from design.md.
- `mupdf` is a test-only dependency.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1"] },
    { "id": 1, "tasks": ["1.3", "2.2", "4.1"] },
    { "id": 2, "tasks": ["1.4", "4.2", "4.3", "4.4"] }
  ]
}
```
