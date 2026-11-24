---
name: new-profession-app
description: Build a new Collarbone app for a profession (a contractor quote, a solar proposal, a care plan) on the skeleton - spec first, then pnpm new:app, config, theme, fonts, blocks, mock script and tests - without touching skeleton/. Use when the user asks for a new app, a new profession or a new document type.
---
# New profession app

The rule: an app is a config file, a theme and a handful of block files, plus the thin scaffold `pnpm new:app`
generates. The steering file `new-app` has the details and the reasons; this is the checklist. `apps/travel` is the
reference.

## Steps

1. **Spec.** Create `.kiro/specs/<app>-<document>/` with `requirements.md`, `design.md`, `tasks.md` and
   `.config.kiro` (`{"specId": "<uuid>", "workflowType": "requirements-first", "specType": "feature"}`), modelled
   on `.kiro/specs/travel-itinerary/`. One requirement per block, one for the agent's role and block order, one per
   attachment flow. Blocks are covered by the `block-contract` and `pdf-pagination` properties; do not invent new
   property numbers.
2. **Scaffold.** `pnpm new:app <name>`, then `pnpm install` (ask the person to run it if your shell may not). It
   copies the route and page files, layout, `globals.css`, `collarbone.server.ts`, Next, PostCSS, TypeScript and
   Vercel config from `apps/travel`, and generates `package.json` (name `<name>`), `.env.example`,
   `instrumentation.ts`, `collarbone.config.ts`, `theme.css`, an example block `blocks/callout.tsx` and
   `mock/<name>-demo.ts`. Do not add logic to the copied route and page files.
3. **Config.** `apps/<app>/collarbone.config.ts`:
   `defineApp({ name, tagline?, agent: { role, instructions, starters? }, blocks })`. There is no theme option.
4. **Fonts and theme.** Set the four `next/font` faces in `app/layout.tsx` (`--font-display-face`,
   `--font-sans-face`, `--font-document-face`, `--font-mono-face`); `apps/<app>/theme.css`: document roles and fonts
   only, scoped to `:root .doc-scope, :root .cb-doc`; an accent that is not blue; never `--color-work-*`.
5. **Blocks.** For each block in the spec, follow the `add-a-block` skill (or delegate to the `block-builder`
   agent). Reuse skeleton text blocks for prose. Remove the example `callout` block when it is not used.
6. **Mock script.** `mock/<name>-demo.ts`: a scripted run that writes a typical document with every block
   (`AGENT_MODEL=mock:<name>-demo`), one model call per batch of 1 to 4 blocks with a `say` between batches, anchored
   with `after: ctx.outline.at(-1)?.id ?? null`.
7. **Verify.**
   ```
   pnpm typecheck && pnpm lint && pnpm test
   APP=<name> pnpm test:blocks && APP=<name> pnpm test:pdf
   pnpm test:smoke <name>     # the demo in a real browser: stream, every block, Mobile, PDF, read page
   AGENT_MODEL=mock:<name>-demo pnpm --filter <name> exec next dev -p 3200   # look at it; not port 3100
   git status skeleton/      # must print nothing
   ```
   Root `pnpm test:e2e` runs the travel app only. End-to-end tests for the new app need its own
   `playwright.config.ts`, `e2e/` and `test:e2e` script, modelled on `apps/travel`.
8. **Break it.** Run the `breaker` agent on every block; turn each failure into a fix in the block.

## If the skeleton has a gap

Stop and report: what the app needs, why config and blocks cannot express it, and the smallest extension point.
Only the person can allow skeleton edits (`COLLARBONE_EDIT_SKELETON=1`).
