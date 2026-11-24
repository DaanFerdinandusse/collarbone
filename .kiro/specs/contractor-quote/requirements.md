# Requirements Document

## Introduction

The second Collarbone app, Quotewell: a building contractor and the Quote_Agent write one renovation quote together.
The contractor describes the job (or pastes site notes), the agent streams the quote into the document, and the
contractor fixes any block while the agent keeps writing. The quote goes to a homeowner as a link or a PDF. The app
is a config file, a theme, five block files with two helper modules and the thin scaffold every app carries, in
`apps/quote`; it changes nothing in `skeleton/`. Its blocks are checked by the `block-contract` and `pdf-pagination`
properties; this spec adds no properties of its own (`docs/architecture.md`, section 12). Prose (scope of work,
exclusions, a closing note) uses the skeleton's text blocks.

## Glossary

- **Quote_App**: The Next.js app in `apps/quote` (package `quote`, app name "Quotewell").
- **Quote**: The Document the Contractor and the Quote_Agent write together.
- **Quote_Agent**: The agent run configured by `apps/quote/collarbone.config.ts`.
- **Contractor**: The building contractor using the Quote_App.
- **Homeowner**: The client who receives the Quote.
- **Quote_Blocks**: The five block definitions in `apps/quote/blocks/`: `cover`, `lineItems`, `schedule`, `totals`, `terms`.
- **Mock_Script**: The scripted run `AGENT_MODEL=mock:quote-demo` in `apps/quote/mock/quote-demo.ts`.
- **Money**: A number plus an ISO 4217 currency code; it is formatted only in the render, and every computed amount is rounded to whole cents.

## Requirements

### Requirement 1

**User Story:** As a Contractor, I want the quote to open with a cover, so that the Homeowner sees the project, the site, the quote number and how long the price holds.

#### Acceptance Criteria

1. THE `cover` block SHALL hold a required project title, client name, site address, quote number, issue date and valid-until date (not before the issue date), and an optional contractor (company) name and one-line subtitle.
2. THE `cover` block SHALL set `pdf.keepTogether`.
3. THE Quote_Agent SHALL use the `cover` block once, as the first block. It SHALL take every field from the Contractor and never invent a quote number, a client name or an address.

### Requirement 2

**User Story:** As a Contractor, I want labour and priced items in a table that adds itself up, so that the Homeowner can check every line and I make no arithmetic mistakes.

#### Acceptance Criteria

1. THE `lineItems` block SHALL hold a currency, an optional title (for example "Labour") and 1 to 40 rows. Each row has a required description, quantity (greater than 0), unit (for example `h`, `m²`, `item`) and unit price (not negative), and an optional note.
2. THE `lineItems` block SHALL show each row's line total as quantity times unit price rounded to cents, and a section total of the rows. It SHALL store neither.
3. THE `lineItems` block SHALL set `pdf.splitAt` to its rows, so a table taller than a page breaks between rows.
4. WHEN the `doc` container is narrow, THE `lineItems` block SHALL put each description on its own line above the quantity, unit, unit price and total, without hiding any column.
5. THE Quote_Agent SHALL write one `lineItems` block for labour and further blocks for other priced work, and SHALL compute nothing: the block adds up.

### Requirement 3

**User Story:** As a Contractor, I want the phases of the job as bars across weeks, so that the Homeowner sees when each part happens and how long the job takes.

#### Acceptance Criteria

1. THE `schedule` block SHALL hold a required number of weeks (1 to 20) and 1 to 12 phases, each with a required name, first week and length in weeks (every phase inside the schedule), and an optional note, and an optional start date and title.
2. THE `schedule` block SHALL draw each phase as a bar across week columns, with week numbers above, and SHALL write each phase's weeks as text ("Weeks 2 to 4") so the bars are not the only carrier of the information.
3. THE `schedule` block SHALL set `pdf.keepTogether`.

### Requirement 4

**User Story:** As a Contractor, I want a totals block, so that the Homeowner sees the subtotal, the VAT, the total and the deposit due on acceptance.

#### Acceptance Criteria

1. THE `totals` block SHALL hold a currency, a VAT rate in percent (0 to 100) and optional deposit percent (1 to 100) and note.
2. THE `totals` block SHALL show the subtotal (the sum of every row of every `lineItems` block in the document, computed in the render and never stored), VAT, total (subtotal plus VAT) and, when a deposit percent is set, the deposit due on acceptance (deposit percent of the total), each rounded to cents. It SHALL store only the inputs.
3. THE `totals` block SHALL set `pdf.keepTogether`.
4. THE Quote_Agent SHALL NOT write a subtotal; the `totals` block takes it from the rows, also after the Contractor edits a row.

### Requirement 5

**User Story:** As a Contractor, I want payment terms and a place for the Homeowner to sign, so that an accepted quote is a signed document.

#### Acceptance Criteria

1. THE `terms` block SHALL hold required payment terms and optional client name and contractor name.
2. THE `terms` block SHALL show a fixed acceptance sentence and a signature line and date line for the client (and for the contractor when a contractor name is set). The lines are drawn, never form inputs, in every mode.
3. THE `terms` block SHALL set `pdf.keepTogether`, so that the signature is never alone on a page.
4. THE Quote_Agent SHALL use `terms` once, as the last block.

### Requirement 6

**User Story:** As a Contractor, I want the agent to follow the shape of a quote, so that the first draft needs little change.

#### Acceptance Criteria

1. THE Quote_Agent SHALL write: `cover`; a heading and paragraphs for the scope of work, with a bullet list of inclusions and a paragraph of exclusions; `lineItems` for labour and for other priced work; `schedule`; `totals`; `terms`.
2. THE Quote_Agent SHALL write in batches of 1 to 4 blocks, use plain values (dates as YYYY-MM-DD, money as numbers with an ISO currency code) and leave out an optional field it does not know.
3. WHEN the Contractor changes a block, THE Quote_Agent SHALL keep it, and say so in one short line when its own update was rejected.

### Requirement 7

**User Story:** As a Contractor, I want the app to look like a trade document, so that it feels like mine and not a travel brochure.

#### Acceptance Criteria

1. THE Quote_App theme SHALL use a slate green accent for the document and SHALL NOT use blue.
2. THE Quote_App theme SHALL override document roles and fonts only, scoped to `:root .doc-scope, :root .cb-doc`, and SHALL NOT touch the `--color-work-*` tokens.
3. THE Quote_App SHALL change nothing under `skeleton/`.
