---
inclusion: always
---
# Repository structure (contract section 2)

```
skeleton/              workspace package @collarbone/skeleton, exports TypeScript source (no build step)
  src/doc/             pure document core: types, ops, apply, replay, diff, client sync, outline (no React, no I/O)
  src/blocks/          defineBlock, defineApp, registry, built-in text blocks; contract/ = the block contract kit
  src/db/              Drizzle schema, driver switch (PGlite or Postgres), document store, chat store, turn guard
  src/agent/           durable agent runtime: workflow, steps, tools, stream parts, route handlers; codex/ provider
  src/client/          browser data layer: useChatSession, useDocumentSession (ops in, ops out)
  src/editor/          BlockNote integration: schema from registry, ghosts, locks, human-op capture, editor.css
  src/ui/              workspace shell, chat, artifact dock, view switch, home page, tokens.css
  src/print/           read-only renderer (DocumentView), document.css, print.css, PDF function and route, PDF suite
  src/testing/         mock model (defineMockScript), PDF readers (testing/pdf), runtime probe
apps/<app>/            Next.js app: collarbone.config.ts, theme.css, blocks/, mock/, thin app/ routes, e2e/
  collarbone.server.ts   export const api = createWorkspaceApi(app); the API route files re-export from it
  instrumentation.ts     installCollarbone(app), imports the mock scripts, starts the Workflow world
scripts/               new-app.mjs (pnpm new:app), codex-connect.mjs (pnpm codex:connect)
vitest.config.ts       pnpm test; vitest.blocks.config.ts: pnpm test:blocks; vitest.pdf.config.ts: pnpm test:pdf
.kiro/                 specs, steering, hooks, agents, settings/mcp.json, skills
docs/                  architecture.md (the contract), adding-a-block.md
```

## The one rule

**An app is a config file, a theme and a handful of block files**, plus the thin scaffold `pnpm new:app` generates.
Everything else is the skeleton. If building an app seems to need a change in `skeleton/`, that is a skeleton bug or
a missing extension point: name it, stop, and ask. Do not work around it in the app. A hook blocks writes under
`skeleton/` unless the person sets `COLLARBONE_EDIT_SKELETON=1`.

## Route and page files are thin, not all one line

- `app/api/**/route.ts` (chats, docs, ops, files, workspaces): one line each,
  `export const POST = api.routes.messages.POST`.
- `app/api/docs/[docId]/pdf/route.ts`: `export const { GET } = createPrintApi(app).routes.pdf`, plus
  `runtime = 'nodejs'` and `maxDuration = 60`.
- `app/d/[docId]/page.tsx` and `app/d/[docId]/print/page.tsx`: `createPrintApi(app).pages.read` / `.print` and
  `.metadata`.
- `app/page.tsx`: `<Home app workspaces create />` with an inline `create` server action that calls
  `api.createWorkspace()` and redirects to `/w/<docId>`.
- `app/w/[docId]/page.tsx` loads the snapshot and renders `app-workspace.tsx`, a `"use client"` module that passes
  the app config to `<Workspace app snapshot />` (the config cannot cross from a server page to a client component).
- `app/layout.tsx`: the four `next/font` faces and the stylesheet order.

Add no logic to these files; they are the same in every app.

## Where things go

- A new block: one file `apps/<app>/blocks/<kebab-name>.tsx`, registered in `apps/<app>/collarbone.config.ts`.
  Helpers next to the blocks are `.ts` unless they contain JSX; they are never registered.
- A skeleton-wide block (paragraph, heading, ...): `skeleton/src/blocks/`.
- A mock script: `apps/<app>/mock/<name>.ts`, imported in `apps/<app>/instrumentation.ts`.
- Property tests: `skeleton/src/**/*.property.test.ts`; the PDF suite's are `skeleton/src/print/*.property.pdf.test.ts`
  (`.ts`, never `.tsx`: Kiro only links `.ts` files).
- Unit tests: `*.test.ts(x)` next to the code (`pnpm test` runs `skeleton/src/**` and `apps/*/**`, except the
  contract kit, `*.pdf.test.ts` and `e2e/`). End to end: `apps/<app>/e2e/*.spec.ts`.
- A new `"use step"` module in the skeleton must be added to `sideEffects` in `skeleton/package.json`, or it is
  silently dropped from the step bundle ("Step function not registered"). Only `./src/agent/steps.ts` is listed.
- Specs: `.kiro/specs/<folder>/` with folders `document-ops`, `editing-together`, `block-contract`,
  `pdf-pagination`, `durable-agent-stream`, `travel-itinerary`; one new spec folder per new app.

## The contract wins

`docs/architecture.md` is the contract. If code and the contract disagree, fix one of them in the same change.
Names, types, folder layout, versions and property titles come from it.
