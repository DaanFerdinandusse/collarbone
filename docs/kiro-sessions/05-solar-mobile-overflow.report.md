<!-- Kiro CLI 3.5.0, headless, 23 Nov 2026. One prompt (05-solar-mobile-overflow.prompt.md), 3 minutes. The text below is the end of Kiro's output, unedited. -->

`pnpm test:smoke solar` now passes, and so do the block contract tests and the PDF tests for solar.

**What was wrong:** In edit mode, each month's kWh figure in the `production` block is a number input. It was set to `w-[7ch]` (seven characters wide), which is wider than a column of the 12-column chart at 390 px. The grid columns can't shrink below their content, so the chart ended up 8 px wider than the document and the whole page scrolled sideways. Read and print render plain text instead of the input, which is why the block contract tests passed.

**What I changed:** One line in `apps/solar/blocks/production.tsx`. The month input's class changed from `w-[7ch] [writing-mode:horizontal-tb]` to `h-[48px] w-full min-w-0 px-0 text-center [writing-mode:vertical-rl]`. The input now fills its column and reads vertically, like the figure it replaces in read mode. I didn't touch `skeleton/` and didn't commit.

**Side effect I didn't check:** I only ran the smoke test. I didn't open the editor to see how the vertical input looks or whether typing in it feels right.

**Commands:**
- `pnpm test:smoke solar`: ALL PASS. This includes "the Mobile view does not scroll sideways".
- `APP=solar pnpm test:blocks`: 5 files and 91 tests passed.
- `APP=solar pnpm test:pdf`: 5 files and 11 tests passed.
- `pnpm typecheck`: passed.
- `pnpm lint`: ran with no errors.

`git status` also lists changes to the three `next-env.d.ts` files. I didn't edit them, and I assume running the smoke test regenerated them. The untracked `docs/kiro-sessions/05-solar-mobile-overflow.prompt.md` was already there.
