# Design Document: pdf-pagination

## Overview

One render, printed. The Print_Page renders the Document with the read-only renderer and a print stylesheet
(`@page { size: A4 portrait; margin: ... }`). Pagination rules come from the block definitions: `keepTogether`
becomes `break-inside: avoid` on a block-level wrapper (never a flex item), `keepWithNext` becomes
`break-after: avoid`. The PDF_Service prints the page with headless Chromium. The tests generate Documents of
random length from registered blocks and their Fixtures, produce the PDF through the same function, and inspect
it with mupdf.

Contract: #[[file:docs/architecture.md]] section 8.

## Architecture

```mermaid
graph LR
  G[fast-check: random document from registry fixtures] --> DB[(PGlite)]
  DB --> PP[Print_Page /d/docId/print]
  PP --> CH[headless Chromium page.pdf]
  CH --> PDF[PDF bytes]
  PDF --> MU[PDF_Reader: mupdf]
  MU --> CK{properties 1 to 3}
```

## Components and Interfaces

### Component 1: Print stylesheet (`skeleton/src/print/print.css`)

`@page` size and margins; wrapper classes `.cb-keep-together { break-inside: avoid; display: block }` and
`.cb-keep-with-next { break-after: avoid }`; trailing empty text blocks render nothing.

### Component 2: PDF function (`skeleton/src/print/pdf.ts`)

```ts
function renderPdf(url: string, opts?: { chromePath?: string }): Promise<Uint8Array>
```

`puppeteer-core`; locally the installed Chrome or `PDF_CHROME_PATH`; on Vercel `@sparticuz/chromium`. Waits for
fonts (`document.fonts.ready`) and images before `page.pdf({ printBackground: true, preferCSSPageSize: true })`.

### Component 3: PDF_Reader (`skeleton/src/testing/pdf.ts`)

```ts
function pageBoxes(pdf: Uint8Array): Array<{ width: number; height: number }>
function pageTexts(pdf: Uint8Array): string[]
function blankPageIndices(pdf: Uint8Array): number[]
function paintedOutsideIndices(pdf: Uint8Array): number[]
function pagesContaining(pdf: Uint8Array, marker: string): number[]
```

Each generated block carries a unique marker word at its start and end, so a test can find which pages a block
touches.

## Data Models

### Model 1: Generated test document

```ts
interface PdfCase { blocks: Array<{ type: string; fixture: string; marker: string }>; seed: number }
```

Built by an arbitrary that picks registered blocks and Fixtures (including the `extreme` ones), varies the
document length from 1 to 40 blocks, and pads with text blocks so that keep-together blocks land near page feet.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: A keep-together block is never split across pages

For any generated Document, every Keep_Together_Block that is at most one Content_Height tall has its start marker and end marker on the same page, and every Keep_With_Next_Block ends on the page where the next block starts.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: No page is blank

For any generated Document, including Documents that end with empty text blocks, no page of the PDF is uniform in colour, and the last page holds the last non-empty block.

**Validates: Requirements 2.1, 2.2**

### Property 3: Nothing is painted outside the page

For any generated Document, every page has the A4 portrait media box, no text run or image is painted outside it, and the concatenated page text contains every non-empty text field in document order.

**Validates: Requirements 3.1, 3.2, 3.3**

## Error Handling

### Error Scenario 1: Chrome missing locally

**Condition**: No Chrome found and `PDF_CHROME_PATH` unset.
**Response**: 503 with a plain message naming `PDF_CHROME_PATH`; the PDF view in the dock shows that message, not a spinner.

### Error Scenario 2: Fonts or images fail to load

**Condition**: A font or image request fails during printing.
**Response**: Print with the fallback font and the reserved image box; log the failure. Never hang: a 20 s cap on waiting.

## Testing Strategy

### Unit Testing Approach

Vitest: the print stylesheet contains the wrapper rules; the renderer puts `keepTogether` on a block-level element
and never on a flex item; the route returns 404 for a missing Document.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0, `numRuns` >= 100 per property (Chromium is reused across runs).
Files: `skeleton/src/print/pagination.property.test.ts` (Property 1), `skeleton/src/print/blank-pages.property.test.ts`
(Property 2), `skeleton/src/print/painted-bounds.property.test.ts` (Property 3), run by `pnpm test:pdf`. Each is
tagged `// Feature: pdf-pagination, Property N: <title>`. A failure prints the shrunk `PdfCase` (block types,
fixtures, length) and saves the PDF under `test-results/`.
