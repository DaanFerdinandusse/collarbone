<!-- Kiro CLI 3.5.0, headless, 23 Nov 2026. One prompt (03-quote-fixes.prompt.md), 6 minutes, 3.8 credits. The text below is Kiro's final message, unedited. -->

All three fixes and the schedule wrapping are in. Typecheck, lint, tests, the block contract tests and the PDF tests pass. Nothing is committed and `skeleton/` is untouched.

**What changed (`apps/quote`)**
1. **Subtotal.** `totals` no longer has `subtotal` in its schema. Its render adds up every row of every `lineItems` block in `doc` through a new `subtotalOf` helper in `blocks/fields.ts`. VAT, total and deposit work from that sum, and the subtotal follows when you edit a row by hand. The editable subtotal input is gone. I added `fixtureDoc` (two line-item tables) so the contract tests render the fixtures with real rows. I also removed the subtotal from the mock script and from the agent's instructions. The instructions now say to update only the row, because the totals follow.
2. **"Section total" in the PDF** (`line-items.tsx`). The table container was `flex flex-col`, and Chromium ignores page-break rules on flex items. It is now a block, and the total row has `break-before: avoid`. The "Add a line" button became `block`. To check it, I printed a PDF of 14 tables of 8 to 21 rows and extracted the text per page with `pdftotext`. No page starts with "Section total".
3. **Agent instructions** (`collarbone.config.ts`). It now drafts with what it knows, leaves unknown optional fields out, and never invents a price or a VAT rate. It names what is missing in the closing line, and asks only when the request can't be understood at all. `totals` still needs a VAT rate. The instructions say to leave `totals` out until the rate is given.
4. **Schedule phase titles.** The editor field is now a wrapping `textarea` (`field-sizing: content`).

I also added a unit test for `subtotalOf` in `blocks/fields.test.ts`. I updated `contractor-quote/requirements.md` and `design.md`, which still described a stored subtotal.

**Commands**
- `pnpm typecheck`: passed.
- `pnpm lint`: passed.
- `pnpm test`: 280 of 280 tests passed.
- `APP=quote pnpm test:blocks`: 87 of 87 tests passed.
- `APP=quote pnpm test:pdf`: 11 of 11 tests passed.
- `next dev -p 3200` with `AGENT_MODEL=mock:quote-demo`: ran it and printed the PDF check above.
- `git status skeleton/`: clean.

I did not check the schedule wrapping or the live subtotal update in a browser. The agent-instruction change was not tried with a real model, so the "no questions before writing" behaviour is untested.

**Template and instructions gaps**
- The PDF suite never caught the orphaned total row, because it only checks `keepTogether` blocks. `blocks.md` already warns about this, but nothing tests it.
- The new-profession-app skill's Verify step says to "look at it" but doesn't say how to see a PDF. `pdftotext` per page was the quickest check.
- Starting `next dev` rewrites `apps/quote/next-env.d.ts`. I reverted it. The skill's Verify step doesn't mention this.
- The old quote spec told the agent to compute the subtotal. The "numbers that follow from other blocks" rule in `blocks.md` arrived after that spec was written.
