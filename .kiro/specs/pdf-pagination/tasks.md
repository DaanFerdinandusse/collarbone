# Implementation Plan: pdf-pagination

## Overview

Print stylesheet and PDF function first, then the mupdf reader and the document generator, then the three
properties. Depends on `block-contract` tasks 1 and 2.3 (registry and read/print renderer).

## Tasks

- [x] 1. Print page and PDF function
  - [x] 1.1 Write the print stylesheet (`@page` with the sheet background, keep-together, keep-with-next and keep-group rules) in `skeleton/src/print/print.css`, and the keep groups, `splitAt` seams and skipped empty text blocks in `skeleton/src/print/document-view.tsx`
    - _Requirements: 1.1, 1.2, 2.2, 3.1_
  - [x] 1.2 Implement `renderPdf({ url, headers? } | { html })`, `settlePage`, `printToPdf` and the browser choice (`PDF_CHROME_PATH`, local Chrome, `@sparticuz/chromium`) in `skeleton/src/print/pdf.ts`
    - _Requirements: 4.1, 4.2_
  - [x] 1.3 Implement `createPrintApi(app)` with the PDF route (404, 503 without Chrome, `?download=1`) and the read and print pages in `skeleton/src/print/api.tsx`
    - _Requirements: 4.1, 4.3, 4.4, 4.5_
  - [x] 1.4 Write unit tests for the route and the page geometry in `skeleton/src/print/api.test.ts`, and for the wrappers and keep groups in `skeleton/src/print/document-view.test.tsx`
    - _Requirements: 1.1, 4.3, 4.4, 4.5_

- [x] 2. Test helpers
  - [x] 2.1 Implement the mupdf PDF_Reader in `skeleton/src/testing/pdf.ts`
    - _Requirements: 2.1, 3.1, 3.2, 3.3_
  - [x] 2.2 Implement the `PdfCase` arbitrary, the marker links and the case printer in `skeleton/src/print/pdf-case.ts`, the checks in `pdf-checks.ts` and the runner in `pdf-run.ts`
    - _Requirements: 1.1, 1.2, 2.2_

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Properties (`pnpm test:pdf`)
  - [x] 4.1 Add the `test:pdf` script and `vitest.pdf.config.ts` at the repository root, and the check self-tests in `skeleton/src/print/checks.pdf.test.ts` and `render-pdf.pdf.test.ts`
    - _Requirements: 1.1, 2.1, 3.2, 4.1_
  - [x] 4.2 Write property test for a keep-together block is never split across pages in `skeleton/src/print/pagination.property.pdf.test.ts`
    - **Property 1: A keep-together block is never split across pages**
    - **Validates: Requirements 1.1, 1.2**
  - [x] 4.3 Write property test for no page is blank in `skeleton/src/print/blank-pages.property.pdf.test.ts`
    - **Property 2: No page is blank**
    - **Validates: Requirements 2.1, 2.2**
  - [x] 4.4 Write property test for nothing is painted outside the page in `skeleton/src/print/painted-bounds.property.pdf.test.ts`
    - **Property 3: Nothing is painted outside the page**
    - **Validates: Requirements 3.1, 3.2, 3.3**

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs 400 documents per target by default (`PDF_RUNS`, at least 100).
- PDF test files end in `.pdf.test.ts` so that `pnpm test` does not start Chrome.
- No test checks yet that a block taller than a page breaks only between its `splitAt` seams (criterion 1.3).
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
