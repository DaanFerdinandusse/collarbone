# Requirements Document

## Introduction

Every custom block is one file: `defineBlock({ type, title, agent, schema, fixtures, pdf, skeleton, Render })`.
The engine derives everything else from the registered list, including the block contract tests, which run over
every registered block and every fixture with no test file per block. For a new profession you only add blocks;
these tests are what make that safe. This spec guards promises 5, 6 and 7 (`docs/architecture.md`, sections 1, 5
and 9). Code lives in `skeleton/src/blocks`, the contract tests in `skeleton/src/blocks/contract/` and the read and print renderer in `skeleton/src/print`.

## Glossary

- **Block_Definition**: The object passed to `defineBlock`.
- **Block_Registry**: The list of Block_Definitions an app registers in `collarbone.config.ts` plus the skeleton's text blocks.
- **Fixture**: Example data in a Block_Definition: `typical`, `minimal`, `extreme` (the worst realistic content), plus any extra named fixtures.
- **Render**: The single render function of a block; `mode` is `edit`, `read` or `print`.
- **Contract_Runner**: The generic test kit in `skeleton/src/blocks/contract/` (`pnpm test:blocks`) that renders every block, Fixture and generated variant through the Document_View in Chromium.
- **Document_View**: The read-only renderer `DocumentView` in `skeleton/src/print/document-view.tsx`, used by the read page, the print page and the Contract_Runner.
- **PDF_Suite**: `pnpm test:pdf`, the tests of the `pdf-pagination` spec.
- **Field_Mark**: The attribute `data-field="<path>"` on the outermost element that exists only because of one field (its seat: label, separator and value); the path is a schema key or a dot path into a list (`rows.0.note`).
- **Doc_Container**: The element with `container-name: doc` that every block lays out against.
- **Derived_Artifacts**: The BlockNote block spec, the agent tool schema, the agent block catalog and the insert menu built from the Block_Registry.
- **Stored_Form**: Block data after JSON serialisation into the BlockNote string prop `data` and into the `jsonb` column.

## Requirements

### Requirement 1

**User Story:** As a developer adding a block, I want every block to declare the same parts and every fixture to be valid, so that the engine can derive the rest and the tests can run with no test file per block.

#### Acceptance Criteria

1. THE Block_Registry SHALL accept a Block_Definition only when it declares a camelCase `type`, `title`, `agent.whenToUse`, a `z.object` `schema` with no field named `type` and no `.catch()`, Fixtures `typical`, `minimal` and `extreme` that each parse and survive storage, and `Render`, and SHALL default `pdf.keepTogether` and `pdf.keepWithNext` to false and `skeleton.minHeight` to 96.
2. IF two Block_Definitions in one Block_Registry share a `type`, or a `type` is a reserved name (a text block type, a BlockNote type such as `image` or `table`, `doc`, `document`) or starts with `ghost`, THEN THE Block_Registry SHALL throw a `RegistryError` naming the type when the app config is imported.
3. THE Contract_Runner SHALL parse every Fixture of every registered block with that block's `schema` without an error.
4. FOR ALL data accepted by a block's `schema`, converting to the Stored_Form and parsing back with the `schema` SHALL produce data equal to the original (round trip).

### Requirement 2

**User Story:** As a reader on a phone or of the PDF, I want long text to wrap, so that nothing is cut off or spills out of its card.

#### Acceptance Criteria

1. WHEN a block renders a Fixture in mode `read` inside a Doc_Container 390 px wide and 1024 px wide, and in mode `print` at the printable width of the paper, THE Render SHALL keep every element and every text of the block within the Doc_Container horizontally.
2. WHEN string fields of a Fixture are replaced by a 90-character word without spaces or by a very long sentence, or its lists are grown to their maximum length (at most 30 items), THE Render SHALL keep every element and every text of the block within the Doc_Container horizontally at the widths of criterion 2.1.
3. THE Render SHALL show every character of every string field (no ellipsis, no element that clips text with `overflow: hidden` or `clip`, and in print also `auto` or `scroll`).

### Requirement 3

**User Story:** As a client reading the shared page or the PDF, I want to see only real content, so that no editor placeholder or empty label ever appears.

#### Acceptance Criteria

1. WHEN THE Render runs in mode `read` or `print`, THE Render SHALL output no `input`, `textarea`, `select`, `[contenteditable]` or `[placeholder]` element, no placeholder text passed to `edit.text`, and no `undefined`, `null`, `NaN`, `[object Object]` or `Invalid Date`, unless that text is in the data or the block also shows it in mode `edit`.
2. WHEN an optional field is empty in mode `read` or `print`, THE Render SHALL output no label, seat or separator for that field, and no visible element with a Field_Mark that shows no text and no media.
3. WHEN every field of the data is empty in mode `read` or `print`, THE Render SHALL output nothing.
4. WHERE a block shows an optional top-level field whose removal changes the visible text, THE Render SHALL carry a Field_Mark on that field's seat.
5. IF a Field_Mark names a path that is not a field of the block's schema, THEN THE Contract_Runner SHALL report a failure naming the block, the data and the element.

### Requirement 4

**User Story:** As a person switching between Desktop, Mobile and PDF, I want the same document in all three, so that what I approve is what my client gets.

#### Acceptance Criteria

1. WHEN a block renders a Fixture at 1024 px, at 390 px and in mode `print`, THE Render SHALL show the same text content in the same order in all three.
2. THE Render SHALL lay out against the Doc_Container with container queries and use no viewport media queries.

### Requirement 5

**User Story:** As a developer, I want the agent's tools, the editor and the catalog to follow the registry automatically, so that adding a block needs no other change.

#### Acceptance Criteria

1. WHEN an app registers a Block_Definition, THE Block_Registry SHALL include it in the Derived_Artifacts with no other file changed.
2. THE Block_Registry SHALL build the `write_blocks` tool input schema as a discriminated union on `type` over every registered block.
3. THE Block_Registry SHALL list each block's `title`, `agent.whenToUse` and `agent.avoidWhen` in the agent's system prompt.

### Requirement 6

**User Story:** As a reader of the PDF, I want a card to stay on one page, so that no card is cut in half.

#### Acceptance Criteria

1. WHERE a block sets `pdf.keepTogether`, THE Document_View SHALL wrap the block in a block-level element with `break-inside: avoid` that is never a flex item.
2. WHERE a block sets `pdf.keepWithNext`, THE Document_View SHALL set `break-after: avoid` on the block's wrapper, and SHALL wrap a run of `keepWithNext` blocks together with the `keepTogether` block that follows it in one keep group with `break-inside: avoid`.
3. WHERE a block is registered, THE PDF_Suite SHALL place its Fixtures in generated documents of random length and check them with the `pdf-pagination` properties.
4. WHERE a block sets `pdf.splitAt`, THE Document_View SHALL keep each element that selector matches whole (`break-inside: avoid`), so the block breaks only between those elements.
