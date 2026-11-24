# Design Document: block-contract

## Overview

`defineBlock` turns one file into everything a block needs. `defineApp` builds the registry when the app config is
imported; the registry validates every definition and its Fixtures and derives the agent tool schemas, the agent
catalog, the BlockNote spec and the insert menu. The Contract_Runner (`pnpm test:blocks`) iterates every app's
registry: for each block it checks every Fixture and then generated variants, renders them through the real
read-only renderer (`DocumentView`) as static HTML, and measures them in one shared Chromium (`puppeteer-core`)
for overflow, placeholder leaks, unmarked fields and text parity. Because the runner is generic, a new block is
tested the moment it is registered.

Contract: #[[file:docs/architecture.md]] sections 5 and 9; the author's guide is #[[file:docs/adding-a-block.md]].

## Architecture

```mermaid
graph TD
  F[apps/app/blocks/x.tsx defineBlock] --> R[Block_Registry]
  R --> B[BlockNote spec: one string prop data]
  R --> T[write_blocks tool schema: discriminated union]
  R --> C[agent catalog in system prompt]
  R --> M[insert menu]
  R --> P[read and print renderer]
  R --> K[Contract_Runner]
  K -->|every block x every fixture| BR[Chromium page: 390 px, 1024 px, print]
```

## Components and Interfaces

### Component 1: `defineBlock`, `defineApp` and the registry (`skeleton/src/blocks/define-block.ts`, `define-app.ts`, `registry.ts`)

```ts
type RenderMode = 'edit' | 'read' | 'print'
type TextFieldKey<T> = /* keys of T whose value is a string or an optional string */
interface BlockEdit<T> {
  set(patch: Partial<T>): void                                            // merged shallowly into the current data
  text(field: TextFieldKey<T>, options?: { placeholder?: string; multiline?: boolean }): ReactNode
}
interface BlockDefinition<S extends BlockSchema> {                        // BlockSchema = a z.object
  type: string                                                            // camelCase, unique, not reserved, not "ghost..."
  title: string
  agent: { whenToUse: string; avoidWhen?: string }
  schema: S
  fixtures: { typical: z.input<S>; minimal: z.input<S>; extreme: z.input<S> } & Record<string, z.input<S>>
  pdf?: { keepTogether?: boolean; keepWithNext?: boolean; splitAt?: string }   // splitAt: CSS selector of allowed seams
  skeleton?: { minHeight: number }                                        // default 96
  Render(props: { data: z.output<S>; mode: RenderMode; edit?: BlockEdit<z.output<S>> }): ReactNode
}
function defineBlock<S extends BlockSchema>(definition: BlockDefinition<S>): BlockDefinition<S>
function createRegistry(blocks: readonly AnyBlockDefinition[]): Registry   // throws RegistryError
interface Registry extends DataValidator {
  entries: readonly BlockEntry[]          // text blocks first, then custom blocks in registration order
  blockItemSchema: z.ZodType<BlockItem>   // { type, ...data }, a discriminated union on type
  toolInputSchemas: ToolInputSchemas      // write_blocks, update_block, remove_block, move_block, read_document
  catalog: string                         // the block catalog for the agent's system prompt
  validate(type, data); preview(type, partial); entry(type); definition(type); itemToBlock(item); blockToItem(block)
}
function defineApp(definition: AppDefinition): AppConfig                  // { ...definition, registry }
interface AppDefinition {
  name: string
  tagline?: string                                                        // one line on the home page
  agent: { role: string; instructions: string; starters?: readonly string[] }
  blocks: readonly AnyBlockDefinition[]
}
```

`edit.text` takes a top-level string field only. A nested string (a list item's label, a row's amount) is edited
with an input of the block's own and `edit.set` of the whole list.

### Component 2: Derived artifacts

- `skeleton/src/blocks/registry.ts`: `toolInputSchemas`, `blockItemSchema` and `catalog`; `text-blocks.ts` holds the
  built-in text blocks.
- `skeleton/src/editor/schema.tsx` (`createEditorSchema(registry)`): one BlockNote block spec per custom block,
  with its data in one string prop `data` (JSON); `skeleton/src/editor/menus.tsx` (`slashMenuItems`): the insert menu.
- `skeleton/src/print/document-view.tsx` (`DocumentView`): the read and print render with the keep-together,
  keep-with-next and keep-group wrappers and the `splitAt` seams (spec `pdf-pagination`).

### Component 3: Contract_Runner (`skeleton/src/blocks/contract/`)

- `targets.ts`: the apps under test (every `apps/*` with a `collarbone.config.ts`, or the one named by `APP`;
  `COLLARBONE_APP` is an alias) and each app's page CSS: `skeleton/src/ui/tokens.css`, the app's `app/globals.css`
  compiled with its PostCSS config (Tailwind), its `theme.css`, every `*.css` under its `blocks/`, then
  `print/document.css` and `print/print.css`. `vite-app-alias.ts` resolves the app's `@/...` imports.
- `fixtures.ts`: each block's Fixtures, and Fixtures for the built-in text blocks.
- `variants.ts`: generated data seeded from the Fixtures; the schema decides which changes stand.
- `render.ts`: `blockHtml(registry, type, data, mode)` through `DocumentView`; `declaredPlaceholders`.
- `browser.ts`, `global-setup.ts`, `setup-file.ts`: one Chromium for the whole run; every page gets its own browser
  context. `png.ts` serves every image as a 1600 x 1000 PNG, offline.
- `measure.ts`: the in-page measuring script. `checks.ts`: `storageViolations`, `overflowViolations`,
  `placeholderViolations`, `unmarkedFieldViolations`, `parityViolations`. `data.ts`: paths, emptiness, the stored-form
  round trip.
- `run.ts`: `checkProperty(ctx, entry, property, options)` runs every Fixture, then fast-check variants, and returns
  a short report naming the block, the Fixture, the change, the width and the element, with `CONTRACT_SEED=<n>`.
- `*.property.test.ts`: one test per property over every block of every target.
- `kit.test.tsx`, `samples/`: the kit's own tests on three sample blocks and one block broken for each check.

## Data Models

### Model 1: Stored_Form

`JSON.parse(JSON.stringify(schema.parse(x)))` must parse with the schema to the same data (compared with
`jsonEqual`, because `jsonb` reorders keys). It is the BlockNote prop `data` and the `jsonb` column. Dates are ISO
strings in the schema, never `Date` objects.

### Model 2: Generated variants

Each variant starts from a Fixture and changes it one step at a time; a step stands only if the schema still accepts
the data, and the variant records its changes for the report.

- `longTextArb`: strings replaced by a 90-character word without a break opportunity or by a sentence of 60 to
  120 words, lists grown to their maximum length (at most 30 items).
- `sparseArb`: optional fields removed, strings emptied, lists cleared, wherever the schema allows.
- Property 2 uses `longTextArb`, Property 3 `sparseArb`, Properties 1 and 4 both. The unmarked-field check of
  Property 3 runs on the Fixtures.

Fields that no Fixture fills are never generated, so `extreme` should fill every optional field.

### Model 3: Emptiness and Field_Marks

A value is empty when it is missing, `null`, only whitespace, a boolean, or a list or object holding only empty
values; a number, `0` included, is content. A shell is a visible `[data-field]` element whose field is empty or that
shows no text and no media (`img` with a `src`, `svg`, `video`, `canvas`, `picture`, `iframe`, `object`).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Every fixture satisfies its schema and survives storage

For any registered block and any of its Fixtures, and for any data generated from the block's schema, the data parses with the schema, and converting it to the Stored_Form and back yields equal data.

**Validates: Requirements 1.3, 1.4**

### Property 2: No block overflows its container at any width

For any registered block, any Fixture or generated variant (including 90-character unbroken words, very long sentences and lists at their maximum), at container widths of 390 px and 1024 px in mode `read` and at the printable width in mode `print`, no element or text of the block extends past the Doc_Container horizontally and no element clips text.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 3: Read and print never show placeholders or empty fields

For any registered block and any Fixture or sparse variant, the `read` and `print` renders contain no form control, no `contenteditable`, no `[placeholder]`, no declared placeholder text, no empty field shell and no Field_Mark outside the schema, mark every shown optional top-level field whose removal changes the text, and render nothing when every field is empty.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

### Property 4: Desktop, mobile and print show the same text

For any registered block and any Fixture or generated variant, the visible text at 1024 px, at 390 px and in `print` mode is the same sequence of words.

**Validates: Requirements 4.1, 4.2**

## Error Handling

### Error Scenario 1: Invalid definition

**Condition**: A definition is missing a part, a Fixture does not parse or does not survive storage, the schema uses `.catch()` or has a `type` field, or a type is duplicated, reserved or starts with `ghost`.
**Response**: `createRegistry` throws a `RegistryError` naming the block type and the problem when the app config is imported.

### Error Scenario 2: Render throws

**Condition**: A Render throws on some data.
**Response**: `DocumentView` renders nothing for that block and the other blocks still show (promise 5). The Contract_Runner reports the throw (`RenderFailure`) as a failure of whichever property met it, with the data.

## Testing Strategy

### Unit Testing Approach

Vitest in `skeleton/src/blocks/registry.test.ts`: `createRegistry` rejects duplicates, reserved names and bad
Fixtures; the tool schemas are a discriminated union on `type` and convert to JSON Schema as the AI SDK does it;
`preview` keeps the fields of a streaming block that already parse; the catalog lists every block; `defineApp`
builds the registry. The kit's own tests (`skeleton/src/blocks/contract/kit.test.tsx`, run by `pnpm test:blocks`)
show that the sample blocks pass and that each check fails on a block broken for it, with a short report.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0. Per block, every Fixture is checked first, then
`max(30, ceil(100 / number of blocks))` generated variants (`CONTRACT_RUNS` overrides it; `CONTRACT_SEED` replays a
failure), so each property runs at least 100 generated cases over a registry. All four properties run in
`pnpm test:blocks` (`vitest.blocks.config.ts`), because the root `vitest.config.ts` excludes
`skeleton/src/blocks/contract/**`; Property 1 needs no browser. Files in `skeleton/src/blocks/contract/`:
`schema.property.test.ts` (1), `overflow.property.test.ts` (2), `placeholders.property.test.ts` (3),
`parity.property.test.ts` (4). Each is tagged `// Feature: block-contract, Property N: <title>`. The keep-together
check of Requirement 6 is Property 1 of the `pdf-pagination` spec, run by `pnpm test:pdf`.
