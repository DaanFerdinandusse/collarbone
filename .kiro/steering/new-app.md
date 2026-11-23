---
inclusion: auto
name: new-app
description: How to build a Collarbone app for a new profession (a quote, a proposal, a plan, a report) on the skeleton. Use when the user asks for a new app, a new profession, a new document type, or a new folder under apps/.
---
# Building an app for a new profession

The rule: **an app is a config file, a theme and a handful of block files. The skeleton stays untouched.**
`apps/travel` is the reference app; copy its shape, not its blocks.

## Steps

1. **Write the spec first.** Create `.kiro/specs/<app>-<document>/` (for example `contractor-quote`) with
   `requirements.md`, `design.md`, `tasks.md` and `.config.kiro`, modelled on `.kiro/specs/travel-itinerary/`:
   - the profession and the document, as user stories;
   - one requirement per block: what it shows, its fields, when the agent uses it;
   - the agent's role and the order it writes blocks in;
   - any attachment the person drops in (what the agent reads from it).
   The app's blocks are covered by the `block-contract` properties; an app spec adds no properties unless it
   adds pure logic. Property-test tasks, if any, are required (no `*`).
2. **Create the app folder** by copying the non-block files of `apps/travel`: `package.json` (rename it
   `@collarbone/<app>`), `next.config.ts`, `vercel.json`, `instrumentation.ts`, `tsconfig.json`, the `app/`
   route files (one-line re-exports of skeleton handlers and pages; do not add logic to them) and `e2e/`
   (adapt the specs to the new mock script).
3. **Write `collarbone.config.ts`:**
   ```ts
   export default defineApp({
     name: 'Contractor quote',
     agent: { role: 'You prepare a contractor quote ...', instructions: '...' },
     blocks: [cover, scope, materialsTable, schedule, totals],
     theme,
   })
   ```
4. **Write `theme.css`:** override document roles and fonts only (accent, headings, document font). Never
   touch `--color-work-*`. Pick an accent that is not blue.
5. **Add the blocks**, one file each in `apps/<app>/blocks/`, following the `blocks` steering file
   (use the `add-a-block` skill or the `block-builder` agent). Reuse skeleton text blocks for prose.
6. **Write a mock script** for the agent (`AGENT_MODEL=mock:<app>-demo`) that writes a typical document, so the
   e2e tests and the demo need no API key.
7. **Verify:** `pnpm typecheck`, `pnpm test`, `pnpm test:blocks`, `pnpm test:pdf`, `pnpm test:e2e`. Then run the
   `breaker` agent on each block.
8. **Check the skeleton is untouched:** `git status skeleton/` must be clean. If it is not, revert and report the
   missing extension point instead.

## If the skeleton really has a gap

Stop. Describe the gap (what the app needs, why config and blocks cannot express it) and propose the smallest
extension point. A person decides; they set `COLLARBONE_EDIT_SKELETON=1` to let you edit `skeleton/`, and the
change then comes with a test and a contract update in `docs/architecture.md`.
