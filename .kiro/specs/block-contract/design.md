# Design Document: block-contract

## Overview

`defineBlock` turns one file into everything a block needs. The registry validates definitions at app start and
derives the BlockNote spec, the agent tool schema, the agent catalog and the insert menu. The Contract_Runner
iterates the registry: for each block and each Fixture it parses, round-trips, and renders in a real browser
(Playwright Chromium, driven from vitest or `@playwright/test`), measuring overflow, placeholder leaks and text
parity. Because the runner is generic, a new block is tested the moment it is registered.

Contract: #[[file:docs/architecture.md]] sections 5 and 9.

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
interface BlockDefinition<S extends z.ZodObject> {
  type: string
  title: string
  agent: { whenToUse: string; avoidWhen?: string }
  schema: S
  fixtures: { typical: z.input<S>; minimal: z.input<S>; extreme: z.input<S> } & Record<string, z.input<S>>
  pdf?: { keepTogether?: boolean; keepWithNext?: boolean; splitAt?: string }   // splitAt: CSS selector of allowed seams
  skeleton?: { minHeight: number }
  Render: (props: { data: z.output<S>; mode: 'edit' | 'read' | 'print'; edit?: BlockEdit<z.output<S>> }) => ReactNode
}
function defineBlock<S extends z.ZodObject>(def: BlockDefinition<S>): BlockDefinition<S>
function createRegistry(blocks: readonly AnyBlockDefinition[]): Registry   // throws RegistryError on duplicate, reserved or ghost type
function defineApp(def: AppDefinition): AppConfig                           // builds the registry when the config is imported
```

### Component 2: Contract_Runner (`skeleton/src/blocks/contract/`)

- `harness.ts`: mounts the read/print renderer for one block in a page with a Doc_Container of a given width.
- `measure.ts`: `overflowingElements(root)` (any descendant with `scrollWidth > clientWidth + 1` or a box outside
  the block's box), `visibleText(root)`, `placeholderLeaks(root, def)`.
- `*.property.test.ts`: one test per property, iterating `registry × fixtures` and generated variants.
- Runs with `pnpm test:blocks`; the app under test is chosen by `COLLARBONE_APP` (default `travel`).

## Data Models

### Model 1: Stored_Form

`JSON.stringify(schema.parse(x))` in the BlockNote prop `data` and the `jsonb` column; read back with
`schema.parse(JSON.parse(s))`. Dates are ISO strings in the schema, never `Date` objects.

### Model 2: Generated variants

For Properties 2 to 4 the runner also renders variants of each Fixture: every string field replaced by a
200-character unbroken token, every optional field removed, every optional field set, and lists at the schema's
maximum length (fast-check arbitraries derived from the zod schema, with the Fixture as a seed).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Every fixture satisfies its schema and survives storage

For any registered block and any of its Fixtures, and for any data generated from the block's schema, the data parses with the schema, and converting it to the Stored_Form and back yields equal data.

**Validates: Requirements 1.3, 1.4**

### Property 2: No block overflows its container at any width

For any registered block, any Fixture or generated variant (including 200-character unbroken strings), and container widths of 390 px and 1024 px, no descendant of the block extends past the block's box horizontally and every character of every string field is rendered.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 3: Read and print never show placeholders or empty fields

For any registered block and any Fixture or generated variant, the `read` and `print` renders contain no input, no `contenteditable`, no declared placeholder text and no label for an empty optional field, and render nothing when every field is empty.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 4: Desktop, mobile and print show the same text

For any registered block and any Fixture or generated variant, the visible text at 1024 px, at 390 px and in `print` mode is the same sequence of words.

**Validates: Requirements 4.1, 4.2**

## Error Handling

### Error Scenario 1: Invalid definition

**Condition**: A definition is missing a part, or a type is duplicated or starts with `ghost`.
**Response**: `createRegistry` throws at app start with the block file and the missing part.

### Error Scenario 2: Render throws

**Condition**: A Render throws on some data.
**Response**: The read/print renderer shows nothing for that block and logs it; the other blocks render (promise 5). The Contract_Runner reports the throw as a failure of Property 3 with the data.

## Testing Strategy

### Unit Testing Approach

Vitest: `createRegistry` rejects duplicates, ghost types and missing parts; the derived tool schema accepts each
Fixture wrapped as `{ type, ...data }` and rejects unknown types; the catalog text lists every block.

### Property-Based Testing Approach

**Property Test Library**: fast-check 4.11.0, `numRuns` >= 100 per property (the runs are spread over
`registry × fixtures × variants`). Property 1 runs in `pnpm test` (no browser): `skeleton/src/blocks/contract/schema.property.test.ts`.
Properties 2 to 4 run in `pnpm test:blocks` with Chromium: `overflow.property.test.ts`, `placeholders.property.test.ts`,
`parity.property.test.ts` in `skeleton/src/blocks/contract/`. Each is tagged `// Feature: block-contract, Property N: <title>`.
The keep-together check of Requirement 6 is Property 1 of the `pdf-pagination` spec, run by `pnpm test:pdf`.
