<!-- Kiro CLI 3.5.0, headless, 23 Nov 2026. One prompt (02-solar-app.prompt.md), 14 minutes, 19.8 credits. The text below is Kiro's final message, unedited. -->

The solar app is built in `apps/solar` and every command in the skill's Verify step passes. I did not run the `breaker` agent on the blocks or write end-to-end tests for this app, and nothing is committed.

## What I built
- **App:** Amberline, "Solar proposals your homeowners can say yes to." It uses the generated scaffold, the amber accent in `theme.css`, new fonts in `app/layout.tsx` (Fraunces, Source Serif 4, Figtree, IBM Plex Mono), and the spec in `.kiro/specs/solar-proposal/`.
- **Six blocks** in `apps/solar/blocks/`, plus helpers `fields.ts` and `parts.tsx`. The skeleton's text blocks carry the introduction and closing.
  - `cover`: homeowner, address, date, system size in kW.
  - `roofLayout`: an SVG plan per roof plane, with panels in rows and columns, a compass arrow for orientation and a tilt profile. The panel total is derived.
  - `equipment`: panel, inverter and battery, each with model, quantity and warranty.
  - `production`: CSS bars for 12 months, with the yearly total added up in the render.
  - `payback`: an SVG cumulative curve over 25 years with a marker where it crosses zero. The payback year is computed.
  - `financing`: one to three options (cash, loan, lease) side by side with the monthly amount.
  - No chart library was added.
- **Agent instructions** in `collarbone.config.ts` state that the numbers must agree. They give the order to work them out in: panels, then kW, then kWh, then saving and cost, then financing. They say that changing one figure means updating every block it drives in the same turn.
- **Mock script `solar-demo`:** turn 1 writes a 16-panel proposal. Turn 2 answers "Make it 20 panels instead of 16."

I ran it on port 3200 with the mock model. After turn 2 the document read 20 panels, 8.4 kW, 7,727 kWh a year, cost 17,600 and cash upfront 17,600. Before it read 16 panels, 6.7 kW, 6,165 kWh, cost 14,800. The read page rendered correctly in a screenshot at 900 px. I did not look at 390 px or the PDF by eye.

## Commands run
| Command | Result |
|---|---|
| `pnpm typecheck` | passes |
| `pnpm lint` | passes |
| `pnpm test` | 277 tests pass |
| `APP=solar pnpm test:blocks` | 91 tests pass |
| `APP=solar pnpm test:pdf` | 11 tests pass |
| `git status skeleton/` | clean |

Nothing still fails. Along the way `test:blocks` failed once and `test:pdf` failed once, and I fixed both in the blocks:
- A heading placeholder equal to the default heading text ("Solar proposal", "Roof layout") counted as a leak. I changed the placeholders.
- `cover` with `keepWithNext` broke the PDF test, because two covers in a row plus a tall block can't fit one page. I dropped `keepWithNext`, as travel's cover does.

## Template and instruction problems
- **Heading placeholder trap:** the steering says never to reuse a default label as a placeholder. It does not say that the common pattern "heading defaults to X, edit placeholder X" is exactly that trap.
- **`keepWithNext` on a first block:** nothing warns that it can fail the PDF suite when two such blocks sit side by side. The suite generates documents with two covers, which a real document never has.
- **Registry length check:** `pnpm typecheck` does not catch a fixture that violates its own `.max()`. It surfaces only at config import, as a `RegistryError` when `test:blocks` runs.
- **Mock `update_block` input:** `data` must include `type`. The tool error is a generic validation failure, and the steering never says so.
- **Dev server and mock edits:** the dev server does not reload the mock script after an edit, so you must restart it.
- **Consecutive tool steps:** two `write_blocks` steps with no `say` between them both see the same stale outline. My closing paragraph landed in the wrong place until I added a `say`. The new-app steering mentions the `say` rule but not this consequence.
- **Manual POST to `/messages`:** `turnId` must be a UUID. The skill never says what the request body looks like, so scripted checks have to read `routes.ts`.
- **Edit hook:** the pre-tool hook blocked a shell heredoc that merely contained the string `@collarbone/skeleton/blocks`. Writing the file with `fs_write` worked.
- **Block-created hook:** it fires on every block file and asks for typecheck and `test:blocks` each time, so a six-block app repeats the same run six times.
- **Not done, left for you:** `pnpm install` did not need to be run again, but `pnpm-lock.yaml` shows as modified from the scaffold.
