# Requirements Document

## Introduction

The PDF is the same render as the read page, printed by headless Chromium from the print route. A PDF that splits
a card, adds a blank page or cuts content at the page edge is the failure clients notice first. This spec guards
promises 1 and 7 (`docs/architecture.md`, sections 1 and 8). Code lives in `skeleton/src/print`; the tests read the
produced file with mupdf.

## Glossary

- **PDF_Service**: `GET /api/docs/[docId]/pdf`, which loads the print page in headless Chromium and returns `page.pdf({ printBackground, preferCSSPageSize })`.
- **Print_Page**: The read-only renderer at `/d/[docId]/print` with the print stylesheet.
- **Keep_Together_Block**: A block whose definition sets `pdf.keepTogether: true`.
- **Keep_With_Next_Block**: A block whose definition sets `pdf.keepWithNext: true`.
- **Content_Height**: The height of one page minus its margins, from the print stylesheet's `@page` rule.
- **PDF_Reader**: The test helpers in `skeleton/src/print` that read a PDF with mupdf: page boxes, text per page, painted bounding boxes, blank-page detection.

## Requirements

### Requirement 1

**User Story:** As a client reading the PDF, I want every card on one page, so that no card is cut in half across two sheets.

#### Acceptance Criteria

1. WHEN a Keep_Together_Block is at most one Content_Height tall, THE PDF_Service SHALL place all text and images of that block on exactly one page.
2. WHEN a Keep_With_Next_Block is followed by another block, THE PDF_Service SHALL place the start of the following block on the same page as the end of the Keep_With_Next_Block.
3. IF a block is taller than one Content_Height, THEN THE PDF_Service SHALL split the block only between the elements matched by the block's `pdf.splitAt` selector.

### Requirement 2

**User Story:** As a client, I want no blank pages, so that the PDF looks finished.

#### Acceptance Criteria

1. THE PDF_Service SHALL produce only pages that contain painted content other than the page background.
2. WHEN the Document ends with empty text blocks, THE PDF_Service SHALL end the PDF on the page with the last non-empty block.

### Requirement 3

**User Story:** As a client, I want everything inside the page, so that no text or image is cut at the paper's edge.

#### Acceptance Criteria

1. THE PDF_Service SHALL produce every page with the A4 portrait media box.
2. THE PDF_Service SHALL paint every text run and image inside the page's media box.
3. FOR ALL Documents, the concatenated page text of the PDF SHALL contain every non-empty text field of the Document in document order.

### Requirement 4

**User Story:** As a person, I want the PDF view in the dock to show the real file, so that what I see is what I send.

#### Acceptance Criteria

1. WHEN THE PDF_Service receives a request for an existing Document, THE PDF_Service SHALL respond with `application/pdf` produced from the Print_Page with `printBackground` and `preferCSSPageSize`.
2. WHERE `PDF_CHROME_PATH` is set, THE PDF_Service SHALL launch that Chrome; WHERE the app runs on Vercel, THE PDF_Service SHALL use `@sparticuz/chromium`.
3. IF the Document does not exist, THEN THE PDF_Service SHALL respond with status 404.
