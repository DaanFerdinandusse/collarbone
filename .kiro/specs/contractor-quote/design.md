# Design Document: contractor-quote

## Overview

`apps/quote` is Quotewell: `collarbone.config.ts`, `theme.css`, five block files, two helper modules
(`blocks/fields.ts`, `blocks/meta.tsx`), a mock script, and the thin scaffold `pnpm new:app quote` generates.
Chat, document, streaming, locks, PDF and storage come from `@collarbone/skeleton`.

Contract: #[[file:docs/architecture.md]] sections 2 and 5. Block rules: `.kiro/steering/blocks.md`.

## Components

- **App config**: `defineApp({ name: 'Quotewell', tagline, agent: { role, instructions, starters }, blocks: [cover, lineItems, schedule, totals, terms] })`. The text blocks come from the skeleton.
- **Theme**: `theme.css` sets slate green document roles (`--doc-accent`, `--doc-accent-ink`, `--doc-wash`, `--doc-band`) and the document type scale. Fonts: Fraunces (display), Public Sans (UI), Source Serif 4 (document), IBM Plex Mono (labels).
- **Blocks**: one file each. Money is stored as plain numbers with one currency code per block and computed in whole cents (`blocks/fields.ts`: `cents`, `lineTotal`, `formatMoney`). Nothing computed is stored, so an edited quantity can never leave a stale total.
- **Helpers**: `fields.ts` (field shapes, money and date formatting), `meta.tsx` (`editOnly`, `overlay`, `DateField`), copied in shape from the travel app.

## Data models

| Block | Fields |
|---|---|
| `cover` | title, client, siteAddress, quoteNumber, issueDate, validUntil; optional contractor, subtitle |
| `lineItems` | currency, rows[{ description, quantity, unit, unitPrice, note? }] (1 to 40); optional title |
| `schedule` | weeks (1 to 20), phases[{ name, startWeek, weeks, note? }] (1 to 12); optional title, startDate |
| `totals` | currency, vatRate; optional depositPercent, note |
| `terms` | paymentTerms; optional clientName, contractorName |

Print options: `cover`, `schedule`, `totals`, `terms` set `keepTogether`; `lineItems` sets `splitAt: '[data-row]'`.

## Agent

Order: cover, scope heading and prose, lineItems (labour), lineItems (other work), schedule, totals, terms.
The totals block computes the subtotal from every `lineItems` block through `doc`; the agent never writes it. The agent drafts with what is known, leaves unknown optional fields out, never invents a price and names what is missing in its closing line.

## Testing strategy

No properties of its own. The block contract (`APP=quote pnpm test:blocks`) and PDF properties
(`APP=quote pnpm test:pdf`) run over the five blocks. A unit test (`blocks/fields.test.ts`) checks the money arithmetic.
