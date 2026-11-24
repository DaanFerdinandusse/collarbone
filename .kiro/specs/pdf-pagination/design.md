# Design Document: pdf-pagination

## Overview

One render, printed. The Print_Page renders the Document with `DocumentView` in mode `print` and two stylesheets:
`document.css` (document typography, every block wrapper `position: relative`) and `print.css` (`@page { size: A4
portrait; margin: 14mm 14mm 16mm; background }`). Pagination rules come from the block definitions: `keepTogether`
becomes `break-inside: avoid` on a block-level wrapper (never a flex item), `keepWithNext` becomes
`break-after: avoid`, and a run of keep-with-next blocks plus the keep-together block after it is wrapped in one
Keep_Group. The PDF_Service prints the page with headless Chromium. The tests (`pnpm test:pdf`) generate Documents
of random length from the registered blocks and their Fixtures, render them to HTML with the same `DocumentView`
and stylesheets, print them with the same `printToPdf`, and inspect the PDF with mupdf.

Contract: #[[file:docs/architecture.md]] section 8.

## Architecture

```mermaid
graph LR
  G[fast-check: random document from registry fixtures] --> DV[DocumentView print + document.css + print.css]
  DV -->|static HTML with marker links| CH[shared Chromium: printToPdf]
  CH --> PDF[PDF bytes]
  PDF --> MU[PDF_Reader: mupdf]
  MU --> CK{properties 1 to 3}
  R[GET /api/docs/docId/pdf] --> PP[Print_Page /d/docId/print]
  PP --> CH2[renderPdf: puppeteer-core]
```

## Components and Interfaces

### Component 1: Stylesheets and wrappers (`skeleton/src/print/print.css`, `document.css`, `document-view.tsx`)

`print.css`: `@page` size, margins and sheet background; `.cb-keep-together { break-inside: avoid }`,
`.cb-keep-with-next { break-after: avoid }`, `.cb-keep-group { break-inside: avoid }`, orphans and widows, exact print
colours, no shadows, image limits. `DocumentView` writes a style rule that keeps every `splitAt` seam whole, skips
empty text blocks and ghost ids, and renders nothing for a block whose `Render` throws. Letter paper is a one-line
change in `@page`; the tests read the size from this file (`pageGeometry(printCss)` in `page-geometry.ts`).

### Component 2: PDF function and route (`skeleton/src/print/pdf.ts`, `api.tsx`)

```ts
type PdfSource = { url: string; headers?: Record<string, string> } | { html: string }
function renderPdf(source: PdfSource): Promise<Uint8Array>
function getPdfBrowser(): Promise<Browser>        // one browser per warm process
function findLocalChrome(): string | null         // PDF_CHROME_PATH, else the first installed Chrome or Chromium
function settlePage(page: Page, capMs?: number): Promise<void>   // fonts and images, 20 s cap
function printToPdf(page: Page): Promise<Uint8Array>             // page.pdf({ printBackground: true, preferCSSPageSize: true })
class PdfUnavailableError extends Error
function createPrintApi(app: AppConfig): PrintApi
interface PrintApi {
  routes: { pdf: { GET(request: Request, context: { params: Promise<{ docId: string }> }): Promise<Response> } }
  pages: { read(props): Promise<ReactNode>; print(props): Promise<ReactNode>; metadata(props): Promise<Metadata> }
  loadDoc(docId: string): Promise<Doc | null>
}
function pdfFileName(title: string): string       // "Lisbon, 4 days" -> "lisbon-4-days.pdf"
```

`puppeteer-core`; locally `PDF_CHROME_PATH` or the installed Chrome; on Vercel `@sparticuz/chromium`. Each PDF gets
its own browser context (a background tab is hidden and stops loading images). The route prints
`new URL('/d/<docId>/print', request.url)`, so the app serves that page on the origin the request came in on; it sends
`VERCEL_AUTOMATION_BYPASS_SECRET` as `x-vercel-protection-bypass` when set. The file name comes from
`documentTitle(doc)`. The app's route files call `createPrintApi(app)` themselves.

### Component 3: PDF_Reader (`skeleton/src/testing/pdf.ts`, tests only)

```ts
function pageBoxes(pdf: Uint8Array): PageBox[]
function pageTexts(pdf: Uint8Array): string[]
function blankPageIndices(pdf: Uint8Array): number[]
function paintedOutside(pdf: Uint8Array): PaintedOutside[]
function pageLinks(pdf: Uint8Array): string[][]
function pagesContaining(pdf: Uint8Array, text: string): number[]
```

### Component 4: Generated cases and the runner (`skeleton/src/print/pdf-case.ts`, `pdf-checks.ts`, `pdf-run.ts`)

Before printing, every block wrapper gets two invisible 1px marker links (`https://collarbone.test/marker/<i>/start`
and `/end`) at its top and bottom edge. mupdf reads the link annotations per page; pagination only moves forward in
document order, so a block whose start and end markers are on the same page was not split. The browser measures each
block's height, so blocks taller than a page are exempt. `pdf-checks.ts` holds `splitViolations`, `blankViolations`
and `paintViolations`; `pdf-run.ts` holds `checkPdfProperty(target, property, check)` and the targets: the skeleton's
sample blocks plus every app, or only the app named by `APP`.

## Data Models

### Model 1: Generated test document

```ts
interface CaseBlock { type: string; fixture?: string; data: unknown }   // fixture: the custom block's fixture name
interface PdfCase { blocks: CaseBlock[] }
```

Built by `pdfCaseArb(target)`: 1 to 40 blocks, text blocks of random length (paragraphs up to 160 words, headings,
list items, quotes, dividers, empty paragraphs) mixed with the target's custom blocks (every Fixture, keep-together
blocks three times as often), followed by 0 to 3 empty paragraphs.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: A keep-together block is never split across pages

For any generated Document, every Keep_Together_Block that is at most one Content_Height tall has its start marker and end marker on the same page, and every Keep_With_Next_Block that fits on one page with the next block ends on the page where the next block starts.

**Validates: Requirements 1.1, 1.2**

### Property 2: No page is blank

For any generated Document, including Documents that end with empty text blocks, no page of the PDF is one flat colour, and the last page holds the last block that shows anything.

**Validates: Requirements 2.1, 2.2**

### Property 3: Nothing is painted outside the page

For any generated Document, every page has the paper size of `print.css`, nothing is painted outside a page, and every visible text node of every block is in the PDF text of the pages that block spans.

**Validates: Requirements 3.1, 3.2, 3.3**

## Error Handling

### Error Scenario 1: Chrome missing locally

**Condition**: No Chrome found and `PDF_CHROME_PATH` unset.
**Response**: `PdfUnavailableError`; the route answers 503 with a plain message naming `PDF_CHROME_PATH`, and the PDF view in the dock shows an error state with "Try again".

### Error Scenario 2: Fonts or images fail to load

**Condition**: A font or image request fails during printing.
**Response**: `settlePage` waits for fonts and images with a 20 s cap, then prints with what loaded. A broken image hides its alt text (`document.css`).

## Testing Strategy

### Unit Testing Approach

Vitest in `pnpm test`: `skeleton/src/print/document-view.test.tsx` (the container named `doc`, list numbering,
empty text blocks and ghosts render nothing, one bad block never takes the others with it, pagination classes and
keep groups, safe links) and `skeleton/src/print/api.test.ts` (the route prints the app's print page and names the
file, `?download=1`, 404 without starting Chrome, 503 without Chrome, `pdfFileName`, `pageGeometry`). In
`pnpm test:pdf`: `render-pdf.pdf.test.ts` (a page over HTTP with its image, a missing print page fails loudly, HTML
directly) and `checks.pdf.test.ts` (each check fires on a deliberately broken stylesheet: a split card, an orphaned
heading, a blank page, text pushed off the page).

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0, 400 documents per property and target by default (`PDF_RUNS`
overrides it, keep it at 100 or more; `PDF_SEED` replays a failure). One Chromium is shared by every test file
(`skeleton/src/blocks/contract/global-setup.ts`). Files: `skeleton/src/print/pagination.property.pdf.test.ts`
(Property 1), `skeleton/src/print/blank-pages.property.pdf.test.ts` (Property 2),
`skeleton/src/print/painted-bounds.property.pdf.test.ts` (Property 3), run by `pnpm test:pdf`
(`vitest.pdf.config.ts`); the `.pdf.test.ts` ending keeps them out of `pnpm test`. Each is tagged
`// Feature: pdf-pagination, Property N: <title>`. A failure prints the shrunk document (block types, fixtures,
length), the replay seed, and saves the PDF to `test-results/pdf/<target>-<property>.pdf`.

The `splitAt` seams (criterion 1.3) are styled by `DocumentView`, but no property checks yet that a block taller
than a page breaks only between its seams.
