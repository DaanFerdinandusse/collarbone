# Requirements Document

## Introduction

A new block for the Collarbone quote app, Quotewell: a `materialsTable` block, in which a Contractor lists the
materials a job needs and the Quote_Agent writes the list together with them. Each line has a description, an
optional product code or supplier, a quantity, a unit and a unit price; the block computes every line total and its
own total. The `totals` block adds the materials into the quote's subtotal. The change is one block file, a line in
the config, an extension of the `totals` helper and fixtures, and a mock script step, in `apps/quote`; it changes
nothing in `skeleton/`. The block is checked by the `block-contract` and `pdf-pagination` properties; this spec adds
no properties of its own (`docs/architecture.md`, section 12).

## Glossary

- **Quote_App**: The Next.js app in `apps/quote` (package `quote`, app name "Quotewell").
- **Quote**: The Document the Contractor and the Quote_Agent write together.
- **Quote_Agent**: The agent run configured by `apps/quote/collarbone.config.ts`.
- **Contractor**: The building contractor using the Quote_App.
- **Materials_Table**: The new block `materialsTable` in `apps/quote/blocks/materials-table.tsx`.
- **Material_Line**: One row of the Materials_Table.
- **Line_Total**: A Material_Line's quantity times its unit price, in whole cents (`lineTotal` in `apps/quote/blocks/fields.ts`).
- **Subtotal**: The amount before VAT that the `totals` block shows, computed by `subtotalOf` in `apps/quote/blocks/fields.ts`.
- **Quote_Blocks**: The registered blocks of the Quote_App: `cover`, `lineItems`, `schedule`, `totals`, `terms`, and, after this spec, `materialsTable`.
- **Mock_Script**: The scripted run `AGENT_MODEL=mock:quote-demo` in `apps/quote/mock/quote-demo.ts`.

## Requirements

### Requirement 1

**User Story:** As a Contractor, I want a table of the materials the job needs, so that the Homeowner sees what is bought, how much of it and what it costs.

This comes from real jobs: a table can have 40 lines, and a product name can be 90 characters long.

#### Acceptance Criteria

1. THE Materials_Table SHALL hold a required currency, 1 to 40 Material_Lines and an optional title.
2. THE Materials_Table SHALL hold, for each Material_Line, a required description (1 to 200 characters), a required quantity (greater than 0, at most 100,000, decimals allowed), a required unit (1 to 20 characters), a required unit price (0 to 1,000,000, before VAT, in the block's currency) and an optional product code or supplier (1 to 80 characters).
3. THE Materials_Table SHALL store no Line_Total and no total.
4. IF a Material_Line from the Quote_Agent fails this schema, THEN THE Quote SHALL reject that block only and keep every other block.

### Requirement 2

**User Story:** As a Contractor, I want the line totals and the table total worked out for me, so that no figure in the quote is typed twice or wrong.

#### Acceptance Criteria

1. THE Materials_Table SHALL show, for each Material_Line, its Line_Total, computed in the render from the quantity and the unit price.
2. THE Materials_Table SHALL show its own total, the sum of its Line_Totals in whole cents, below the last Material_Line.
3. WHEN the Contractor edits a quantity or a unit price, THE Materials_Table SHALL show the new Line_Total and total at once.
4. THE Materials_Table SHALL format money with the block's currency in the `en-GB` locale, with no rounding drift: the total equals the sum of the Line_Totals shown.

### Requirement 3

**User Story:** As a Contractor, I want long product names and a long table to stay readable on a phone and in the PDF, so that the Homeowner can read every line.

#### Acceptance Criteria

1. THE Materials_Table SHALL wrap a long description, product code and unit onto more lines at every width, with no horizontal overflow and no text cut off (90-character unbroken words included).
2. WHEN the `doc` container is 560 px wide or narrower, THE Materials_Table SHALL put each description on its own line above its quantity, unit, unit price and Line_Total, using a container query on `doc`.
3. THE Materials_Table SHALL declare its rows as its split points (`pdf.splitAt: '[data-row]'`) and keep each row whole, so that a table of 40 lines breaks only between rows.
4. THE Materials_Table SHALL keep its total row from standing alone at the top of a page.
5. WHILE the Quote_Agent writes the block, THE Materials_Table SHALL reserve its footprint through `skeleton.minHeight`.

### Requirement 4

**User Story:** As a Contractor, I want empty optional fields to stay out of the quote, so that the Homeowner never sees a blank line or a prompt.

#### Acceptance Criteria

1. WHEN a Material_Line has no product code, or the block has no title, THE Materials_Table SHALL render nothing for it in `read` and `print` mode.
2. WHILE the Contractor edits the block, THE Materials_Table SHALL show the seat of an empty optional field only through `data-edit-only`, and SHALL offer add and remove controls for lines through `data-edit-overlay`.
3. THE Materials_Table SHALL show the same text in `edit`, `read` and `print` mode.

### Requirement 5

**User Story:** As a Contractor, I want the quote's subtotal to include the materials, so that VAT, the total and the deposit are right.

#### Acceptance Criteria

1. THE `totals` block SHALL compute the Subtotal from every Material_Line of every Materials_Table in the Quote, together with every row of every `lineItems` block.
2. WHEN the Contractor edits a Material_Line or the Quote_Agent adds a Materials_Table, THE `totals` block SHALL show the new Subtotal, VAT, total and deposit at once.
3. THE `subtotalOf` helper SHALL skip a block of type `materialsTable` whose data fails its parse, and SHALL sum the Line_Totals in whole cents, as it does for `lineItems`.
4. THE `totals` block fixtures SHALL include a Materials_Table in `fixtureDoc`, so that the contract tests render a Subtotal that contains materials.

### Requirement 6

**User Story:** As a Contractor, I want the agent to write the materials list in the right place and never invent prices, so that the first draft needs little change.

#### Acceptance Criteria

1. THE Quote_Agent SHALL write at most one Materials_Table, after the `lineItems` blocks and before the `schedule`.
2. THE Quote_Agent SHALL write a Material_Line only when the Contractor or the site notes give its quantity and unit price, and SHALL leave the product code or supplier out when it is not given.
3. THE Quote_Agent SHALL write no total and no Line_Total.
4. THE Quote_Agent instructions SHALL no longer say "Do not write a materials table", and SHALL say that the `totals` block adds up the Materials_Table too.
5. WHEN the Quote_Agent's change to a Material_Line is rejected because the Contractor edited that block, THE Quote_Agent SHALL keep the Contractor's version and say so in one short line.

### Requirement 7

**User Story:** As a developer, I want the materials table to be one block file plus its registration, so that the quote app still needs nothing from the skeleton.

#### Acceptance Criteria

1. THE Quote_App SHALL register the Materials_Table in `apps/quote/collarbone.config.ts` after `lineItems`, as one of six Quote_Blocks.
2. THE Quote_App SHALL change nothing under `skeleton/`.
3. THE Materials_Table SHALL have `typical`, `minimal` and `extreme` Fixtures, where `extreme` holds 40 lines, 90-character unbroken words, a long code and the largest allowed numbers.
4. THE Quote_App SHALL pass the `block-contract` and `pdf-pagination` properties for the Materials_Table and every Fixture.
5. WHERE `AGENT_MODEL` is `mock:quote-demo`, THE Quote_Agent SHALL write one Materials_Table in the demo quote, between the labour `lineItems` block and the `schedule`.
