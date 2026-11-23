---
name: new-profession-app
description: Build a new Collarbone app for a profession (a contractor quote, a solar proposal, a care plan) on the skeleton - spec first, then app folder, config, theme, blocks, mock script and tests - without touching skeleton/. Use when the user asks for a new app, a new profession or a new document type.
---
# New profession app

The rule: an app is a config file, a theme and a handful of block files. The steering file `new-app` has the
reasons; this is the checklist. `apps/travel` is the reference.

## Steps

1. **Spec.** Create `.kiro/specs/<app>-<document>/` with `requirements.md`, `design.md`, `tasks.md` and
   `.config.kiro` (`{"specId": "<uuid>", "workflowType": "requirements-first", "specType": "feature"}`), modelled
   on `.kiro/specs/travel-itinerary/`. One requirement per block, one for the agent's role, one per attachment
   flow. Blocks are covered by the `block-contract` properties; do not invent new property numbers.
2. **Folder.** Copy the non-block files of `apps/travel` to `apps/<app>/` (`package.json` renamed to
   `@collarbone/<app>`, `next.config.ts`, `vercel.json`, `instrumentation.ts`, `tsconfig.json`, `app/` one-line
   route re-exports, `e2e/`). Do not copy `blocks/`, `theme.css` or `collarbone.config.ts`.
3. **Config.** `apps/<app>/collarbone.config.ts`: `defineApp({ name, agent: { role, instructions }, blocks, theme })`.
4. **Theme.** `apps/<app>/theme.css`: document roles and fonts only; an accent that is not blue; never
   `--color-work-*`.
5. **Blocks.** For each block in the spec, follow the `add-a-block` skill (or delegate to the `block-builder`
   agent). Reuse skeleton text blocks for prose.
6. **Mock script.** A scripted agent run that writes a typical document (`AGENT_MODEL=mock:<app>-demo`), used by
   the e2e tests and the demo.
7. **Verify.**
   ```
   pnpm install
   pnpm typecheck && pnpm test && pnpm test:blocks && pnpm test:pdf && pnpm test:e2e
   git status skeleton/      # must print nothing
   ```
8. **Break it.** Run the `breaker` agent on every block; turn each failure into a fix in the block.

## If the skeleton has a gap

Stop and report: what the app needs, why config and blocks cannot express it, and the smallest extension point.
Only the person can allow skeleton edits (`COLLARBONE_EDIT_SKELETON=1`).
