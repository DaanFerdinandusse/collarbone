# Design Document: travel-itinerary

## Overview

`apps/travel` is the reference app: `collarbone.config.ts`, `theme.css`, nine block files, one-line route
re-exports, a mock script and end-to-end tests. Everything else (chat, document, streaming, locks, PDF, storage)
comes from `@collarbone/skeleton`. The agent is a travel advisor's assistant that turns a supplier's PDF and a
short brief into a day-by-day itinerary.

Contract: #[[file:docs/architecture.md]] sections 2 and 5. Block rules: `.kiro/steering/blocks.md`.

## Architecture

```mermaid
graph TD
  subgraph apps/travel
    CFG[collarbone.config.ts] --> BL[blocks/*.tsx x9]
    CFG --> TH[theme.css]
    RT[app/ one-line route re-exports]
    E2E[e2e/*.spec.ts + mock:travel-demo]
  end
  subgraph skeleton
    REG[Block_Registry] --> AG[agent runtime]
    REG --> ED[editor]
    REG --> PR[print + PDF]
    UP[composer attachments -> files table]
  end
  CFG --> REG
  RT --> AG
  UP --> AG
```

### Supplier PDF flow

1. The Advisor drops a PDF on the composer; the skeleton composer uploads it (`files` table, max 10 MB) and shows
   an attachment tile; the user message holds a file part with the file id.
2. The turn's first step loads the user message and turns each file id into a file part with the bytes
   (`mediaType: application/pdf`) for the model; bytes never enter the durable run payload as base64 in the
   start input, only inside the step.
3. The agent reads the PDF and writes blocks with the supplier's dates, prices and references.

## Components and Interfaces

### Component 1: App config (`apps/travel/collarbone.config.ts`)

```ts
export default defineApp({
  name: 'Itinerary',
  agent: {
    role: 'You are a travel advisor\'s assistant. You write a day-by-day itinerary the advisor sends to a client.',
    instructions: [
      'Write in this order: cover, statStrip, then per day a dayHeader followed by that day\'s transport, stay, activity, gallery and note blocks, then one priceTable.',
      'Use the dates, prices and booking references in the attached supplier PDF. Leave a field empty when the PDF does not say it; never invent a price.',
      'At most 4 blocks per write_blocks call.',
      'If a change is rejected because the advisor edited the block, keep the advisor\'s version and say so in one short line, for example "Kept your price: € 520".',
    ].join('\n'),
  },
  blocks: [cover, statStrip, dayHeader, activity, stay, transport, gallery, priceTable, note],
  theme,
})
```

### Component 2: Travel_Blocks (`apps/travel/blocks/`)

| File | `type` | Required fields | `pdf` | `skeleton.minHeight` |
|---|---|---|---|---|
| `cover.tsx` | `cover` | title, destination, startDate, endDate | keepTogether | 300 |
| `stat-strip.tsx` | `statStrip` | stats (2 to 6 of value, label) | keepTogether | 96 |
| `day-header.tsx` | `dayHeader` | day, title | keepWithNext | 120 |
| `activity.tsx` | `activity` | title | keepTogether | 140 |
| `stay-card.tsx` | `stay` | name, nights | keepTogether | 180 |
| `transport.tsx` | `transport` | mode, from.place, to.place | keepTogether | 140 |
| `gallery.tsx` | `gallery` | images (1 to 12 of url, alt) | `splitAt` rows | 220 |
| `price-table.tsx` | `priceTable` | currency, rows (1 to 40 of label, amount) | `splitAt` rows | 200 |
| `note.tsx` | `note` | text | keepTogether | 80 |

Each file follows the block contract: `agent.whenToUse`/`avoidWhen` in travel words, a strict zod schema,
`typical`/`minimal`/`extreme` Fixtures, one Render with container queries on `doc`, fields marked with
`data-assemble` ranks, empty optional fields render nothing in `read` and `print`.

### Component 3: Mock script (`apps/travel/mock/travel-demo.ts`)

A fixed sequence of text and tool calls with delays: a short intent line, `read_document`, then `write_blocks` calls
for a three-day trip that uses every Travel_Block, an `update_block` on the day-two stay price (so the e2e test can
race it with an Advisor edit), and a closing summary line.

## Data Models

### Model 1: Shared field shapes

```ts
const money = z.object({ amount: z.number().nonnegative(), currency: z.string().length(3) })
const image = z.object({ url: z.string().url(), alt: z.string().min(1) })
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
```

These live in `apps/travel/blocks/fields.ts` (an app file, not a block; it registers nothing).

## Correctness Properties

This spec adds no properties of its own. The Travel_Blocks are covered by `block-contract` Properties 1 to 4 and
`pdf-pagination` Properties 1 to 3, which run over every registered block and Fixture (Requirement 9.4). The
document, editing and streaming guarantees are covered by `document-ops`, `editing-together` and
`durable-agent-stream`.

## Error Handling

### Error Scenario 1: Attachment refused

**Condition**: A file over 10 MB, or not a PDF or image.
**Response**: The composer refuses it and shows the reason; nothing is uploaded.

### Error Scenario 2: Supplier PDF unreadable

**Condition**: The model cannot read the PDF (scanned image without text, encrypted).
**Response**: The agent says so in one line and asks the Advisor for the key facts; it writes no invented prices.

### Error Scenario 3: Invalid block from the agent

**Condition**: One block in a `write_blocks` call fails its schema.
**Response**: That block is rejected, the others land (promise 5), the agent resends a valid one.

## Testing Strategy

### Unit Testing Approach

Vitest: `collarbone.config.ts` registers exactly the nine blocks; the `priceTable` total is the sum of its rows in
each currency format; the agent instructions contain the block order. The block contract tests need no test file
per block.

### Property-Based Testing Approach

None specific to this spec; `pnpm test:blocks` and `pnpm test:pdf` run the shared properties over the Travel_Blocks
(`COLLARBONE_APP=travel`).

### End-to-End

Playwright in `apps/travel/e2e/` with `AGENT_MODEL=mock:travel-demo` and a supplier PDF fixture: reload mid-stream,
close and reopen the tab, edit the day-two price while the agent writes ("Kept your price: € 520"), offline for 10 s,
Desktop/Mobile/PDF parity, attachment refused over 10 MB.
