# Requirements Document

## Introduction

Every custom block is one file: `defineBlock({ type, title, agent, schema, fixtures, pdf, skeleton, Render })`.
The engine derives everything else from the registered list, including the block contract tests, which run over
every registered block and every fixture with no test file per block. For a new profession you only add blocks;
these tests are what make that safe. This spec guards promises 5, 6 and 7 (`docs/architecture.md`, sections 1, 5
and 9). Code lives in `skeleton/src/blocks`; the contract tests in `skeleton/src/blocks/contract/`.

## Glossary

- **Block_Definition**: The object passed to `defineBlock`.
- **Block_Registry**: The list of Block_Definitions an app registers in `collarbone.config.ts` plus the skeleton's text blocks.
- **Fixture**: Example data in a Block_Definition: `typical`, `minimal`, `extreme` (the worst realistic content), plus any extra named fixtures.
- **Render**: The single render function of a block; `mode` is `edit`, `read` or `print`.
- **Contract_Runner**: The generic test kit in `skeleton/src/blocks/contract/` that renders every block and Fixture in a real browser.
- **Doc_Container**: The element with `container-name: doc` that every block lays out against.
- **Derived_Artifacts**: The BlockNote block spec, the agent tool schema, the agent block catalog and the insert menu built from the Block_Registry.
- **Stored_Form**: Block data after JSON serialisation into the BlockNote string prop `data` and into the `jsonb` column.

## Requirements

### Requirement 1

**User Story:** As a developer adding a block, I want every block to declare the same parts and every fixture to be valid, so that the engine can derive the rest and the tests can run with no test file per block.

#### Acceptance Criteria

1. THE Block_Registry SHALL accept a Block_Definition only when it declares `type`, `title`, `agent.whenToUse`, `schema`, Fixtures `typical`, `minimal` and `extreme`, and `Render`, and SHALL fill the optional `agent.avoidWhen`, `pdf` and `skeleton` with documented defaults.
2. IF two Block_Definitions in one Block_Registry share a `type`, or a `type` starts with `ghost`, THEN THE Block_Registry SHALL throw an error naming the type when the app starts.
3. THE Contract_Runner SHALL parse every Fixture of every registered block with that block's `schema` without an error.
4. FOR ALL data accepted by a block's `schema`, converting to the Stored_Form and parsing back with the `schema` SHALL produce data equal to the original (round trip).

### Requirement 2

**User Story:** As a reader on a phone or of the PDF, I want long text to wrap, so that nothing is cut off or spills out of its card.

#### Acceptance Criteria

1. WHEN a block renders a Fixture inside a Doc_Container 390 px wide and 1024 px wide, THE Render SHALL keep every descendant element within the block's box horizontally.
2. WHEN any string field of a Fixture is replaced by a 200-character string without spaces, THE Render SHALL keep every descendant element within the block's box horizontally at 390 px and at 1024 px.
3. THE Render SHALL show every character of every string field (no ellipsis, no clipping by `overflow: hidden`).

### Requirement 3

**User Story:** As a client reading the shared page or the PDF, I want to see only real content, so that no editor placeholder or empty label ever appears.

#### Acceptance Criteria

1. WHEN THE Render runs in mode `read` or `print`, THE Render SHALL output no input element, no `contenteditable` element and no placeholder text declared by the block.
2. WHEN an optional field is empty in mode `read` or `print`, THE Render SHALL output no label, seat or separator for that field.
3. WHEN every field of the data is empty in mode `read` or `print`, THE Render SHALL output nothing.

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

1. WHERE a block sets `pdf.keepTogether`, THE Render SHALL wrap the block in a block-level element with `break-inside: avoid` that is never a flex item.
2. WHERE a block sets `pdf.keepWithNext`, THE Render SHALL set `break-after: avoid` on the block's wrapper.
3. WHERE a block sets `pdf.keepTogether`, THE Contract_Runner SHALL place each of its Fixtures in generated documents of random length and check it with the `pdf-pagination` properties.
4. WHERE a block sets `pdf.splitAt`, THE Render SHALL allow page breaks only between the elements that selector matches.
