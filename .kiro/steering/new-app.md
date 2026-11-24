---
inclusion: auto
name: new-app
description: How to build a Collarbone app for a new profession (a quote, a proposal, a plan, a report) on the skeleton. Use when the user asks for a new app, a new profession, a new document type, or a new folder under apps/.
---
# Building an app for a new profession

The rule: **an app is a config file, a theme and a handful of block files, plus a thin scaffold that
`pnpm new:app` generates. The skeleton stays untouched.** `apps/travel` (Tidewell) is the reference app; copy its
shape, not its blocks.

## Steps

1. **Write the spec first.** Create `.kiro/specs/<app>-<document>/` (for example `contractor-quote`) with
   `requirements.md`, `design.md`, `tasks.md` and `.config.kiro`
   (`{"specId": "<uuid>", "workflowType": "requirements-first", "specType": "feature"}`), modelled on
   `.kiro/specs/travel-itinerary/`:
   - the profession and the document, as user stories;
   - one requirement per block: what it shows, its fields (required and optional), its `pdf` options, when the agent
     uses it;
   - the agent's role and the order it writes blocks in;
   - any attachment the person drops in (what the agent reads from it).
   The app's blocks are covered by the `block-contract` and `pdf-pagination` properties; an app spec adds no
   properties unless it adds pure logic. Property-test tasks, if any, are required (no `*`).
2. **Generate the app:** `pnpm new:app <name>` (lowercase letters, digits and dashes), then `pnpm install`.
   - It copies from `apps/travel`, unchanged: `app/api/**`, `app/d/**`, `app/w/**` (with the client wrapper
     `app-workspace.tsx`), `app/page.tsx`, `app/layout.tsx`, `app/globals.css`, `app/icon.svg`,
     `collarbone.server.ts`, `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`, `vercel.json`.
   - It generates: `package.json` (package name `<name>`, the travel dependencies, no `test:e2e` script and no
     Playwright), `.env.example`, `instrumentation.ts` (installs the app, imports `./mock/<name>-demo`, starts the
     Workflow world), `collarbone.config.ts` (name, tagline, a generic role, instructions and one starter, one block),
     `theme.css`, an example block `blocks/callout.tsx`, and the mock script `mock/<name>-demo.ts`.
   - It does not generate e2e tests, a README or unit tests.
   - Smoke it: `pnpm test:smoke <name>` runs the demo in a real browser and checks the stream, every block, the Mobile
     view (no sideways scroll, also in edit mode), the PDF and the read page. It must pass before you are done.
   - Run it: `AGENT_MODEL=mock:<name>-demo pnpm --filter <name> exec next dev -p 3200` (port 3100 is the travel e2e
     server's). The root `pnpm dev:travel` script is for the travel app only.
3. **Leave the scaffold alone.** The route and page files stay as generated: API routes re-export one handler each
   from `collarbone.server.ts`; the read page, print page and PDF route call `createPrintApi(app)`; the home page holds
   its `create` server action; the workspace page hands the snapshot to `app-workspace.tsx`, because the config holds
   React renders and zod schemas that cannot cross from a server page to a client component. Do not add logic to
   them. The one scaffold file you change is `app/layout.tsx`, for the fonts (below).
4. **Write `collarbone.config.ts`:**
   ```ts
   export default defineApp({
     name: 'Contractor quote',                    // shown on the home page and in the browser title
     tagline: 'Quotes your clients can say yes to.',   // optional, one line on the home page
     agent: {
       role: 'You prepare a contractor quote ...',      // one or two sentences; opens the system prompt
       instructions: '...',                             // block order, 1 to 4 blocks per write_blocks call, value formats
       starters: ['Quote a bathroom refit for ...'],    // optional, one-click requests in the empty chat
     },
     blocks: [cover, scope, materialsTable, schedule, totals],
   })
   ```
   `defineApp` has no theme option. The skeleton already tells the agent the document tools, the block catalog and
   that the person wins on a conflict; the instructions add what is specific to the document.
5. **Fonts and theme.** In `app/layout.tsx`, load four faces with `next/font` as the CSS variables the skeleton
   reads: `--font-display-face`, `--font-sans-face`, `--font-document-face`, `--font-mono-face` (the copied layout
   loads the travel faces). Keep the stylesheet order: `./globals.css`, `@collarbone/skeleton/ui/styles.css`,
   `@collarbone/skeleton/print/document.css`, `../theme.css`. In `theme.css`, override document roles and fonts only,
   scoped to `:root .doc-scope, :root .cb-doc` (for example `--color-heading`, `--color-body`, `--doc-p-size`). Never
   touch `--color-work-*`. Pick an accent that is not blue.
6. **Add the blocks**, one file each in `apps/<app>/blocks/`, following the `blocks` steering file (use the
   `add-a-block` skill or the `block-builder` agent), and delete `blocks/callout.tsx` and its entry when it is not
   used. Reuse skeleton text blocks for prose. Helpers in `blocks/` are `.ts` unless they contain JSX.
7. **Write the mock script** `mock/<name>-demo.ts` (`AGENT_MODEL=mock:<name>-demo`) so that a typical document is
   written with no API key:
   ```ts
   import { defineMockScript, type MockContext } from '@collarbone/skeleton/testing'
   const lastId = ({ outline }: MockContext) => outline.at(-1)?.id ?? null
   export default defineMockScript('<name>-demo', [
     [ // turn 1 answers the first user message
       { say: 'Here is a first draft.' },
       { tool: 'write_blocks', input: (ctx: MockContext) => ({ after: lastId(ctx), blocks: [{ type: 'cover', ... }] }) },
       { say: 'Done.' },
     ],
   ], { byMessage: { /* a message with exactly this text plays its own turn, for tests */ } })
   ```
   Steps are `{ say, chunkMs? }`, `{ tool, input | (ctx) => input, chunkMs? }` and `{ wait: ms }`. A model call ends
   after a run of consecutive tool steps, so put a `say` between batches; block ids are minted by the server, so find
   blocks through `ctx.outline`. The name must match `^[a-z0-9][a-z0-9-]*$`, and `instrumentation.ts` must import the
   file.
8. **Model.** The real model is chosen by `AGENT_PROVIDER` in `apps/<app>/.env.local`: `anthropic` (default, needs
   `ANTHROPIC_API_KEY`), `openai` (needs `OPENAI_API_KEY`) or `codex` (`pnpm codex:connect <app>`). See `tech.md`.
9. **Verify:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `APP=<app> pnpm test:blocks`, `APP=<app> pnpm test:pdf`.
   Root `pnpm test:e2e` runs the travel app's suite only. For end-to-end tests of the new app, add
   `playwright.config.ts`, `e2e/` and a `test:e2e` script modelled on `apps/travel`, with `@playwright/test` as a dev
   dependency (a person runs `pnpm install`), and run `pnpm --filter <app> test:e2e`. Then run the `breaker` agent on
   each block.
10. **Check the skeleton is untouched:** `git status skeleton/` must be clean. If it is not, revert and report the
    missing extension point instead.

## What tripped earlier builds

Found while two apps (`apps/quote`, `apps/solar`) were built from this file:

- **Fonts.** The copied `app/layout.tsx` loads the travel app's four fonts. Replace the four `next/font` imports;
  keep the variable names.
- **The example block.** `blocks/callout.tsx` is referenced by the generated config and mock script. When you
  delete it, rewrite both in the same step, or typecheck fails in between.
- **Register blocks as you write them.** The block-created hook runs typecheck and the block contract for every new
  block file; a block that is not in `collarbone.config.ts` yet is not tested.
- **Mock script.** `update_block` input is `{ id, data: { type, ...fields } }`: `data` carries the block's `type`.
  Every tool step needs a `say` step before the next one: two tool steps in a row are one model call and both see
  the same outline, so the second anchors in the wrong place. The server does not reload a mock script after an
  edit: restart it.
- **Driving a turn from a script.** `POST /api/chats/<chatId>/messages` takes
  `{ message: { id, role: "user", parts: [{ type: "text", text }] }, turnId: <a UUID> }`.
  `POST /api/workspaces` with `{ title }` returns `{ docId, chatId }`.
- **Sums across blocks.** A block reads the document through `doc` (see the blocks steering). Compute totals from
  the blocks they add up; never ask the agent to type a sum.
- **Asking before writing.** An instruction such as "ask for what is missing before you write" makes a real model
  ask questions instead of drafting. Prefer: draft with what is known, leave unknown optional fields out, and
  list what is missing in the closing line.

## If the skeleton really has a gap

Stop. Describe the gap (what the app needs, why config and blocks cannot express it) and propose the smallest
extension point. A person decides; they set `COLLARBONE_EDIT_SKELETON=1` to let you edit `skeleton/`, and the
change then comes with a test and a contract update in `docs/architecture.md`.
