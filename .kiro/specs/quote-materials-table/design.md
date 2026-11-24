# Design Document: quote-materials-table

## Overview

One new block in `apps/quote`: `materialsTable`, a priced table of materials. It sits next to `lineItems` and is built
the same way (a table that adds itself up, one render, rows as split points). The change touches five places:
`blocks/materials-table.tsx` (new), `blocks/fields.ts` (`subtotalOf`), `blocks/totals.tsx` (fixtures only),
`collarbone.config.ts` (registration and instructions) and `mock/quote-demo.ts`. Nothing under `skeleton/` changes.

Contract: #[[file:docs/architecture.md]] sections 5 and 9. Block rules: `.kiro/steering/blocks.md` and
#[[file:docs/adding-a-block.md]]. Reference block: `apps/quote/blocks/line-items.tsx`.

## Architecture

```mermaid
graph TD
  CFG[collarbone.config.ts] --> MT[blocks/materials-table.tsx NEW]
  CFG --> LI[blocks/line-items.tsx]
  CFG --> TT[blocks/totals.tsx]
  MT --> F[blocks/fields.ts: lineTotal, sum, formatMoney, currencyCode]
  TT --> SUB[subtotalOf in fields.ts: lineItems + materialsTable]
  SUB --> F
  MOCK[mock/quote-demo.ts] --> MT
  CFG -. instructions .-> AG[Quote_Agent]
```

The totals block reads the document through `doc` and computes the Subtotal in its render, so nothing is stored and
the agent cannot get a sum wrong (contract section 5).

## Components and Interfaces

### Component 1: The `materialsTable` block (`apps/quote/blocks/materials-table.tsx`)

```ts
const line = z.object({
  description: z.string().min(1).max(200),
  code: z.string().min(1).max(80).optional(),      // product code or supplier
  quantity: z.number().positive().max(100_000),
  unit: z.string().min(1).max(20),
  unitPrice: z.number().min(0).max(1_000_000),
})
schema: z.object({
  title: z.string().min(1).max(80).optional(),
  currency: currencyCode,
  lines: z.array(line).min(1).max(40),
})
```

| Field | Value |
|---|---|
| `type` | `materialsTable` |
| `title` | `Materials` |
| `agent.whenToUse` | The materials the job needs bought: one line per product with quantity, unit and unit price. Line totals and the table total are added up for you. At most one per quote. |
| `agent.avoidWhen` | Labour or other priced work (use `lineItems`), or the subtotal, VAT or deposit (use `totals`). |
| `pdf` | `{ splitAt: '[data-row]' }` |
| `skeleton.minHeight` | 300 |

The field is called `lines`, not `rows`, so the block's JSON never looks like a `lineItems` block to the agent. The
product code and supplier share one optional field `code`, because `edit.text` edits top-level strings only and a
line's strings are edited with the block's own inputs and `edit.set` of the whole list (as in `lineItems`).

Render (one render, container queries on `doc`):

- A header row, then one `data-row` per line, then a total row (`data-row`, also the last split point). The
  last line and the total row share one wrapper with `break-inside-avoid`, so the total never stands alone at the
  top of a page.
- Wide: a five-column grid, description (with the code under it in a smaller mono face, `data-field="code"`),
  quantity, unit, unit price, line total. At `@max-[560px]/doc:` the description takes its own line and the four
  figures share the next.
- Every text cell has `wrap-anywhere` and `min-w-0`; figures use `tabular-nums lining-nums`.
- Line total = `lineTotal(quantity, unitPrice)`; total = `sum(lines.map(...))`; both shown with
  `formatMoney(amount, currency)`.
- Edit: text areas sized to content (`[field-sizing:content]`) for description and code, number inputs for quantity and
  unit price, add-line and remove-line buttons marked `data-edit-overlay`, the code seat of an empty line marked
  `data-edit-only`. A locked block renders without `edit`.
- `read` and `print`: no code seat when empty, no title element when absent.

Fixtures:

- `typical`: title "Materials", GBP, 5 lines (tiles, adhesive, waterproofing, shower tray, pipework), two with a code.
- `minimal`: EUR, one line, no title, no code.
- `extreme`: CHF, 40 lines; line 1 has a 90-character unbroken description and a 80-character code; line 2 has
  quantity 100,000 and unit price 1,000,000; the others have 90-character names with spaces and 20-character units.

### Component 2: The subtotal (`apps/quote/blocks/fields.ts`, `blocks/totals.tsx`)

`subtotalOf` reads both block types with the same row shape:

```ts
const lineItemRows = z.object({ rows: z.array(z.object({ quantity: z.number(), unitPrice: z.number() })) })
const materialLines = z.object({ lines: z.array(z.object({ quantity: z.number(), unitPrice: z.number() })) })
// lineItems -> data.rows, materialsTable -> data.lines; Line_Totals summed in whole cents by sum()
```

The function stays pure, takes the same argument and returns the same type; a block that fails its parse adds
nothing. `totals.tsx` changes only its `fixtureDoc`: it gains a `materialsTable` entry, so the contract tests render a
Subtotal made of both types. Its schema, agent text and render do not change.

### Component 3: Registration and instructions (`apps/quote/collarbone.config.ts`)

`blocks: [cover, lineItems, materialsTable, schedule, totals, terms]` (the insert-menu order). In `instructions`:
step 3 changes from "Do not write a materials table." to one line saying that materials go in one `materialsTable`
block after the `lineItems` blocks, with a line only when quantity and unit price are given; the sentence "the totals
block adds up every lineItems block" becomes "every lineItems and materialsTable block"; step 4 is the schedule.
The rules on invented prices and the "Kept your ..." line already cover the new block.

### Component 4: Mock script (`apps/quote/mock/quote-demo.ts`)

The existing batch that writes the Labour `lineItems` block gains a `materialsTable` block after it (in the demo's
currency, GBP) with 4 lines for the bathroom refit, one with a code and one with a long name. The batches stay
1 to 4 blocks, anchored after the last block in the outline. The closing line mentions materials.

## Data Models

### Model 1: Material line

```ts
type MaterialLine = { description: string; code?: string; quantity: number; unit: string; unitPrice: number }
type MaterialsTable = { title?: string; currency: string; lines: MaterialLine[] }   // 1 to 40 lines
```

Money is a plain number plus the block's ISO currency code; every computed amount is whole cents.

## Correctness Properties

This spec adds no properties of its own. The Materials_Table is covered by `block-contract` Properties 1 to 4 and
`pdf-pagination` Properties 1 to 3, which run over every registered block and Fixture (Requirement 7.4). The
sum and the document guarantees stay with `document-ops` and `editing-together`.

## Error Handling

### Error Scenario 1: Invalid line from the agent

**Condition**: One line fails the schema (a zero quantity, a 300-character description).
**Response**: The whole `materialsTable` block is rejected and the other blocks of the call land (promise 5). The
tool result says why, and the agent anchors the next block after the last good one.

### Error Scenario 2: Block with unreadable data in the document

**Condition**: `subtotalOf` meets a `materialsTable` whose data does not parse.
**Response**: It adds nothing for that block and never throws, so the `totals` block still renders.

### Error Scenario 3: A person edits while the agent updates the table

**Condition**: The agent's `update_block` for the table meets a person's edit of the same block.
**Response**: The person wins per field for the whole turn (contract section 4). The agent sees the kept fields and
says so in one line.

## Testing Strategy

### Unit Testing Approach

Vitest in `pnpm test`, next to the code: extend `apps/quote/blocks/fields.test.ts` with `subtotalOf` over a document
holding both block types (the sum equals both tables' Line_Totals in whole cents, an unparsable materials block adds
nothing, an empty document is 0). The block contract tests need no test file per block.

### Property-Based Testing Approach

None specific to this spec. `APP=quote pnpm test:blocks` and `APP=quote pnpm test:pdf` run the shared properties over
the Materials_Table and every Fixture, including the 40-line `extreme` fixture (a keep-together or split-at-row table
in a document of random length). The breaker agent adds worst-case content as extra fixtures in the block file only.
