# Design Document: travel-itinerary

## Overview

`apps/travel` is the reference app, Tidewell: `collarbone.config.ts`, `theme.css`, nine block files, two helper
modules (`blocks/fields.ts`, `blocks/meta.tsx`) and a photo library, a mock script, and the thin scaffold every app
carries (route and page files, layout, `instrumentation.ts`, Next and Vercel config). Everything else (chat,
document, streaming, locks, PDF, storage, attachments) comes from `@collarbone/skeleton`. The agent is a travel
advisor's assistant that turns a short brief, or a supplier's PDF, into a day-by-day itinerary.

Contract: #[[file:docs/architecture.md]] sections 2 and 5. Block rules: `.kiro/steering/blocks.md` and
#[[file:docs/adding-a-block.md]].

## Architecture

```mermaid
graph TD
  subgraph apps/travel
    CFG[collarbone.config.ts] --> BL[blocks/*.tsx x9]
    BL --> HP[blocks/fields.ts, meta.tsx, photos.ts]
    LY[app/layout.tsx: fonts, then styles] --> TH[theme.css]
    SRV[collarbone.server.ts: api = createWorkspaceApi app] --> RT[app/api/** one-line re-exports]
    PR[app/d/** and api/docs/docId/pdf: createPrintApi app]
    WS[app/w/docId/page.tsx + app-workspace.tsx]
    INS[instrumentation.ts: installCollarbone, mock scripts, world.start]
    E2E[e2e/*.spec.ts + mock:travel-demo]
  end
  subgraph skeleton
    REG[Block_Registry] --> AG[agent runtime]
    REG --> ED[editor]
    REG --> PRN[print + PDF]
    UP[composer attachments -> files table]
  end
  CFG --> REG
  RT --> AG
  UP --> AG
```

### Supplier PDF flow

1. The Advisor attaches a PDF (button, paste or drop on the chat); the skeleton composer refuses a file over 10 MB
   or of another type with a notice under the composer, uploads the rest to `POST /api/files` (`files` table) and
   shows an attachment tile. The user message holds a file part with the URL `/api/files/<id>`.
2. The model history carries each attachment as a `collarbone-file:<id>` URL (`skeleton/src/agent/messages.ts`);
   `RegistryModel` loads the bytes inside the model step (`withFileBytes`), so the bytes never enter a durable
   payload.
3. The agent reads the PDF and writes blocks with the supplier's dates, prices and references, as its instructions
   say. This step depends on the real model; the Mock_Script does not read attachments.

## Components and Interfaces

### Component 1: App config (`apps/travel/collarbone.config.ts`)

```ts
export default defineApp({
  name: 'Tidewell',
  tagline: 'Itineraries your clients will keep: drafted with you, sent by you.',
  agent: {
    role: "You are a travel advisor's assistant. You draft the day-by-day itinerary document that the advisor reviews, edits and sends to their client.",
    instructions,   // structure, how to write, working together, and the photo library (photoCatalog())
    starters: [ /* three opening requests shown in the empty chat */ ],
  },
  blocks: [cover, statStrip, dayHeader, activity, stay, transport, gallery, priceTable, note],
})
```

The instructions give the block order (Requirement 8.1), 1 to 4 blocks per `write_blocks` call anchored after the
last block written, plain values (dates `YYYY-MM-DD`, times `HH:MM`, money `{ amount, currency }`), photo ids from
the library or an https URL the Advisor gave, never an invented booking reference, the Supplier_PDF rule, and the
"Kept your price" line. There is no `theme` option: the theme is `theme.css`, imported by `app/layout.tsx`.

### Component 2: Travel_Blocks (`apps/travel/blocks/`)

| File | `type` | Required fields | Optional fields | `pdf` | `skeleton.minHeight` |
|---|---|---|---|---|---|
| `cover.tsx` | `cover` | title, destination, startDate, endDate | subtitle, preparedFor, travellers, advisor, photo | keepTogether | 300 |
| `stat-strip.tsx` | `statStrip` | stats (2 to 6 of value, label) | title | keepTogether | 112 |
| `day-header.tsx` | `dayHeader` | day, title | date, location, summary | keepTogether, keepWithNext | 120 |
| `activity.tsx` | `activity` | title | time, durationMinutes, location, description, price, photo, link | keepTogether | 140 |
| `stay-card.tsx` | `stay` | name, nights | location, checkIn, checkOut, roomType, board, pricePerNight, description, amenities (up to 12), photo | keepTogether | 240 |
| `transport.tsx` | `transport` | mode, from, to | fromCode, toCode, departs, arrives, durationMinutes, carrier, service, travelClass, reference, note | keepTogether | 150 |
| `gallery.tsx` | `gallery` | images (2 to 5 of photo, caption?) | caption | keepTogether | 260 |
| `price-table.tsx` | `priceTable` | currency, rows (1 to 40 of label, amount, note?) | title, travellers, included, excluded | `splitAt: '[data-row]'` | 260 |
| `note.tsx` | `note` | text | title, tone (`info` or `important`) | keepTogether | 88 |

`transport.from` and `transport.to` are flat strings, not objects, because `edit.text` edits top-level string
fields only. Nested strings (a stat's value, a row's label, a gallery caption) are edited with the block's own
inputs and `edit.set` of the whole list.

Each file follows the block contract: `agent.whenToUse`/`avoidWhen` in travel words, a strict zod schema,
`typical`/`minimal`/`extreme` Fixtures (extreme holds 90-character unbroken words and the maximum list lengths), one
Render styled with Tailwind utilities and container queries on `doc` (`@max-[560px]/doc:`), `data-assemble` ranks,
a `data-field` mark on every optional field's seat, and quiet editing: `editOnly(value)` on the seats of empty
optional fields and `overlay` on photo pickers. In `read` and `print` an empty optional field renders nothing.

### Component 3: Helper modules (`apps/travel/blocks/fields.ts`, `meta.tsx`, `photos.ts`)

These register nothing; they are app code, not part of the skeleton.

- `fields.ts`: `isoDate`, `clockTime`, `currencyCode`, `money`, `photo` (a library id or an http(s) URL), and the
  formatters `formatMoney(amount, currency)`, `formatDate(iso, 'short' | 'long')`, `formatDateRange(start, end)`,
  `formatMinutes(minutes)` (locale `en-GB`, dates in UTC).
- `meta.tsx`: `facts(entries)` and `MetaLine({ items, className })` (a line of short facts, each fact its own
  `data-field` seat with its separator inside), `editOnly(value)` (`{ 'data-edit-only': '' }` when the value is
  blank), `overlay` (`{ 'data-edit-overlay': '' }`), `DateField` and `ChoiceField` (edit controls that read like the
  document, with the native input laid over the text).
- `photos.ts`: `PHOTOS`, `PHOTO_IDS`, `resolvePhoto(ref)`, `photoCatalog()` (the library for the instructions),
  `photoChoices(current, { optional })` (a photo picker's options).

### Component 4: Mock script (`apps/travel/mock/travel-demo.ts`)

`defineMockScript('travel-demo', [buildItinerary, slowDayThree, answerQuestion], { byMessage: { [TOOL_ERROR_MESSAGE]: toolError } })`.

1. Turn 1: a five-day Lisbon to Porto itinerary for Anna and Tom Whitfield (14 to 18 May 2027, €2,446 for two) that
   uses every Travel_Block plus paragraphs. Each batch of 1 to 4 blocks is its own model call, with a chat line
   between batches, anchored after the last block in the outline; tool input chunks are paced (`WRITE_MS = 60`,
   `SAY_MS = 60`) so the turn plays in about 40 seconds.
2. Turn 2 ("Make day 3 slower"): `read_document`, then `update_block` on the day 3 header, `update_block` on the Pena
   Palace activity (time 10:30), and `remove_block` on the Quinta da Regaleira activity, with ids found through the
   outline. The e2e conflict test edits the Pena block between the two updates.
3. Turn 3: a text-only answer.

`TOOL_ERROR_MESSAGE` ("Test: a write the tool refuses") plays a `write_blocks` call with no blocks at any position
in a chat, for the tool-error and replay e2e scenarios. `mock/smoke.ts` is the short script the runtime probe uses.
`instrumentation.ts` imports both scripts.

## Data Models

### Model 1: Shared field shapes (`apps/travel/blocks/fields.ts`)

```ts
const isoDate = z.iso.date()
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const currencyCode = z.string().regex(/^[A-Z]{3}$/)
const money = z.object({ amount: z.number().nonnegative().max(10_000_000), currency: currencyCode })
const photo = z.union([z.enum(PHOTO_IDS), z.url({ protocol: /^https?$/ })])
```

## Correctness Properties

This spec adds no properties of its own. The Travel_Blocks are covered by `block-contract` Properties 1 to 4 and
`pdf-pagination` Properties 1 to 3, which run over every registered block and Fixture (Requirement 9.4). The
document, editing and streaming guarantees are covered by `document-ops`, `editing-together` and
`durable-agent-stream`.

## Error Handling

### Error Scenario 1: Attachment refused

**Condition**: A file over 10 MB, or not a PDF or image.
**Response**: The composer refuses it and shows the reason under the composer; nothing is uploaded. The files route
also answers 413 or 415.

### Error Scenario 2: Supplier PDF unreadable

**Condition**: The model cannot read the PDF (scanned image without text, encrypted).
**Response**: The instructions tell the agent to say so in one line and ask the Advisor for the key facts; it writes
no invented prices.

### Error Scenario 3: Invalid block from the agent

**Condition**: One block in a `write_blocks` call fails its schema.
**Response**: That block is rejected, the others land (promise 5), and the next block anchors after the last good one.

## Testing Strategy

### Unit Testing Approach

Vitest in `pnpm test`: `apps/travel/collarbone.config.test.ts` (exactly the nine blocks in insert-menu order, every
fixture renders in read, print and edit mode, the instructions give the block order and list the photo library, the
price total and total per person, photo field validation), `apps/travel/blocks/photos.test.ts` (manifest and files
match one to one; under 300 kB, at least 1280 px on the long side, aspect within 0.02 of the manifest) and
`apps/travel/mock/travel-demo.test.ts` (three turns, every block type in turn 1, key figures match the price total,
about 40 seconds, turn 2's calls, turn 3 text only). The block contract tests need no test file per block.

`apps/travel/scripts/gallery.tsx` renders every block, Fixture and mode plus the demo document in headless Chrome
at 1024 px, 390 px and print width, writes screenshots and an A4 PDF, and reports overflow (run from `apps/travel`
with `../../node_modules/.bin/tsx scripts/gallery.tsx [out-dir]`).

### Property-Based Testing Approach

None specific to this spec; `pnpm test:blocks` and `pnpm test:pdf` run the shared properties over the Travel_Blocks
(`APP=travel` limits them to this app).

### End-to-End

Playwright in `apps/travel/e2e/` (`pnpm test:e2e` at the root runs this app's suite) against `next dev` on port 3100
with `AGENT_MODEL=mock:travel-demo` and a fresh data folder `apps/travel/.collarbone/e2e`; `E2E_REUSE=1` attaches to
a server already on port 3100. `editing.spec.ts` has 7 tests: streaming, reload mid-stream, edits while the agent
writes, the kept-your-version conflict (on the Pena Palace description), a locked block refusing typing, fast typing
across saves, offline mid-turn. `reliability.spec.ts` has the nine runtime scenarios (close the tab, refresh, two
tabs and stop, offline for 10 s, double submit and 409, stop saves once, a tool error, a finished turn id replayed, a
reconnecting tab reset) and a test that reads the demo PDF back with mupdf. Not written yet: a Desktop, Mobile and
PDF text parity test and a refused-attachment test (Requirement 10.3).
