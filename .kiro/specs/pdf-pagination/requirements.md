# Requirements Document

## Introduction

The PDF is the same render as the read page, printed by headless Chromium from the print route. A PDF that splits
a card, adds a blank page or cuts content at the page edge is the failure clients notice first. This spec guards
promises 1 and 7 (`docs/architecture.md`, sections 1 and 8). Code lives in `skeleton/src/print`; the tests read the
produced file with mupdf.

## Glossary

- **PDF_Service**: `GET /api/docs/[docId]/pdf` (`createPrintApi(app).routes.pdf` in `skeleton/src/print/api.tsx`), which loads the print page in headless Chromium through `renderPdf` (`skeleton/src/print/pdf.ts`) and returns `page.pdf({ printBackground: true, preferCSSPageSize: true })`.
- **Print_Page**: `DocumentView` in mode `print` at `/d/[docId]/print`, with `document.css` and `print.css`.
- **Keep_Group**: A wrapper `div.cb-keep-group` with `break-inside: avoid` that `DocumentView` puts around a run of Keep_With_Next_Blocks and the Keep_Together_Block that follows them.
- **Keep_Together_Block**: A block whose definition sets `pdf.keepTogether: true`.
- **Keep_With_Next_Block**: A block whose definition sets `pdf.keepWithNext: true`.
- **Content_Height**: The height of one page minus its margins, from the print stylesheet's `@page` rule.
- **PDF_Reader**: The test-only helpers in `skeleton/src/testing/pdf.ts` (package export `@collarbone/skeleton/testing/pdf`) that read a PDF with mupdf: page boxes, text per page, link annotations per page, painted bounds, blank-page detection.

## Requirements

### Requirement 1

**User Story:** As a client reading the PDF, I want every card on one page, so that no card is cut in half across two sheets.

#### Acceptance Criteria

1. WHEN a Keep_Together_Block is at most one Content_Height tall, THE PDF_Service SHALL place all text and images of that block on exactly one page.
2. WHEN a Keep_With_Next_Block is followed by another block and the two fit on one page together, THE PDF_Service SHALL place the start of the following block on the same page as the end of the Keep_With_Next_Block.
3. IF a block is taller than one Content_Height, THEN THE PDF_Service SHALL keep each element matched by the block's `pdf.splitAt` selector whole.

### Requirement 2

**User Story:** As a client, I want no blank pages, so that the PDF looks finished.

#### Acceptance Criteria

1. THE PDF_Service SHALL produce only pages that contain painted content other than the page background.
2. WHEN the Document ends with empty text blocks, THE PDF_Service SHALL end the PDF on the page with the last non-empty block.

### Requirement 3

**User Story:** As a client, I want everything inside the page, so that no text or image is cut at the paper's edge.

#### Acceptance Criteria

1. THE PDF_Service SHALL produce every page with the paper size and orientation of the `@page` rule in `print.css` (A4 portrait).
2. THE PDF_Service SHALL paint every text run and image inside the page's media box.
3. FOR ALL Documents, the text of the pages a block spans SHALL contain every visible text node of that block.

### Requirement 4

**User Story:** As a person, I want the PDF view in the dock to show the real file, so that what I see is what I send.

#### Acceptance Criteria

1. WHEN THE PDF_Service receives a request for an existing Document, THE PDF_Service SHALL respond with `application/pdf` produced from the Print_Page with `printBackground` and `preferCSSPageSize`.
2. WHERE `PDF_CHROME_PATH` is set, THE PDF_Service SHALL launch that Chrome; WHERE it is unset and `VERCEL` or `AWS_LAMBDA_FUNCTION_NAME` is set, THE PDF_Service SHALL use `@sparticuz/chromium`; otherwise THE PDF_Service SHALL use the first installed Chrome or Chromium it finds.
3. IF the Document does not exist, THEN THE PDF_Service SHALL respond with status 404 without starting Chrome.
4. IF no Chrome can be found, THEN THE PDF_Service SHALL respond with status 503 and a message naming `PDF_CHROME_PATH`.
5. WHEN the request has `?download=1`, THE PDF_Service SHALL send the PDF as an attachment named after the document title.
