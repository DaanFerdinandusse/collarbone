# Tidewell: the travel app

The first Collarbone app. A travel advisor and the agent write one itinerary together: the advisor asks (or
drops in a supplier's PDF), the agent streams a day-by-day itinerary into the document, and the advisor edits
any block while the agent writes. Everything else (chat, streaming, locks, the read page, the PDF) is the
skeleton.

The app is:

| File | What it is |
|---|---|
| `collarbone.config.ts` | `defineApp`: the name, the agent's role and instructions, the nine blocks |
| `theme.css` | The document roles of the travel theme (prose scale, heading colour) |
| `blocks/*.tsx` | One file per block |
| `blocks/fields.ts` | Field shapes (money, ISO date, 24-hour time, photo) and the money and date formatters |
| `blocks/meta.tsx` | Shared render parts: the fact line with its field marks, and the quiet edit controls (`DateField`, `ChoiceField`) |
| `blocks/photos.ts` | The photo library manifest: id, src, alt, tags, aspect |
| `public/photos/` | Sixteen photos of Lisbon, Sintra, the Alentejo coast, Porto and the Douro valley |
| `mock/travel-demo.ts` | The scripted demo (`AGENT_MODEL=mock:travel-demo`) |
| `app/` | Thin route and page files that hand over to the skeleton |

## The blocks

| Block | `type` | For |
|---|---|---|
| `cover.tsx` | `cover` | The masthead: hero photo, destination, title, dates, client, advisor |
| `stat-strip.tsx` | `statStrip` | 2 to 6 headline figures as big numerals |
| `day-header.tsx` | `dayHeader` | Day number, date, place, title, one-line summary (kept with what follows in the PDF) |
| `activity.tsx` | `activity` | Time, title, length, place, price per person, description, photo, link |
| `stay-card.tsx` | `stay` | Hotel, nights, check-in and check-out, room, board, price per night, amenities, photo |
| `transport.tsx` | `transport` | A ticket: flight, train, car, ferry, bus or transfer, with times, carrier and reference |
| `gallery.tsx` | `gallery` | 2 to 5 photos with captions, in a fixed layout per count |
| `price-table.tsx` | `priceTable` | Line items in one currency; the total is added up in the render; may split across pages at rows |
| `note.tsx` | `note` | An advisor's tip (`info`) or an important notice (`important`) |

Photo fields take a library id (`"lisbon-alfama-rooftops"`) or an https URL. The agent's instructions list
the library, so it chooses by place and tags.

## The demo script

`AGENT_MODEL=mock:travel-demo` plays three turns, one per message, whatever the message says:

1. A five-day Lisbon to Porto itinerary for two (28 blocks, every block type), written in batches of one to
   four blocks with a line of chat between them. It takes about 40 seconds. Suggested message: "Plan five slow
   days from Lisbon to Porto for Anna and Tom Whitfield, 14 to 18 May, about €2,500 for two."
2. "Make day 3 slower": reads the document, updates the day 3 header and the Pena Palace visit, removes the
   afternoon visit.
3. A text-only answer to "Should they take the train or fly from Lisbon to Porto?".

One message is a test hook rather than a turn of the demo: "Test: a write the tool refuses" plays a
`write_blocks` call with no blocks, at any position in a chat (`byMessage` in `defineMockScript`). The
reliability tests use it for the tool-error and replay scenarios.

## Checking the blocks without Next

```
cd apps/travel
../../node_modules/.bin/tsx scripts/gallery.tsx [out-dir]
```

It renders every block, fixture and mode (read, print, edit) and the demo document to static HTML with the
skeleton tokens, the document stylesheet and this theme, opens them in the installed Chrome (or
`PDF_CHROME_PATH`) at 1024 px and 390 px, writes screenshots, an A4 PDF of the demo document, and reports any
element that overflows the page. The default out-dir is `<tmp>/collarbone-travel-gallery`.

## Tests

`pnpm test:e2e` at the root starts `next dev` on port 3100 with the demo script and a fresh data folder
(`.collarbone/e2e`) and runs Playwright in the installed Chrome: `e2e/editing.spec.ts` (streaming, editing while
the agent writes, conflicts, locks, fast typing, offline edits, reload) and `e2e/reliability.spec.ts` (closed
tab, refresh, two tabs and stop, offline for 10 s, double submit and 409, stop saving the partial reply, a tool
error, a replayed turn id, a reconnect after another client's turn, and the PDF of the demo document read back
with mupdf). `E2E_REUSE=1` attaches to a server already running on port 3100.

`pnpm test` at the root runs `collarbone.config.test.ts` (registration, fixtures, renders, instructions, the
price total), `blocks/photos.test.ts` (manifest against the files) and `mock/travel-demo.test.ts` (every tool
input of the demo parses with the registry's tool schemas and lands with `applyOps`; pacing).

## The photos

Generated locally with Z-Image Turbo (Apache 2.0), one prompt per photo in `scripts/photo-prompts.tsv`
(id, size, prompt), then scaled to about 1600 px and saved as JPEG under 300 kB.
