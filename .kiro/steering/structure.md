---
inclusion: always
---
# Repository structure (contract section 2)

```
skeleton/              workspace package @collarbone/skeleton, exports TypeScript source (no build step)
  src/doc/             pure document core: types, ops, apply, replay, diff (no React, no I/O)
  src/blocks/          defineBlock, registry, built-in text blocks, generic block test kit, contract/ tests
  src/db/              Drizzle schema, driver switch (PGlite or Postgres), document store, chat store
  src/agent/           durable agent runtime: workflow, steps, tools, stream parts, route handlers
  src/client/          browser data layer: chat session hook, document session hook (ops in, ops out)
  src/editor/          BlockNote integration: schema from registry, ghosts, locks, human-op capture
  src/ui/              shell, chat, artifact dock, view switch, tokens.css, stream-reveal
  src/print/           read-only renderer, print stylesheet, PDF function
  src/testing/         mock model, fixtures, PDF helpers, e2e helpers
apps/<app>/            Next.js app: blocks/, theme.css, collarbone.config.ts, thin app/ routes, e2e/
.kiro/                 specs, steering, hooks, agents, settings/mcp.json, skills
docs/                  architecture.md (the contract), adding-a-block.md
```

## The one rule

**An app is a config file, a theme and a handful of block files.** Everything else is the skeleton.
App route files are one-line re-exports of skeleton handlers and pages.
If building an app seems to need a change in `skeleton/`, that is a skeleton bug or a missing extension point:
name it, stop, and ask. Do not work around it in the app. A hook blocks writes under `skeleton/` unless the
person sets `COLLARBONE_EDIT_SKELETON=1`.

## Where things go

- A new block: one file `apps/<app>/blocks/<kebab-name>.tsx`, registered in `apps/<app>/collarbone.config.ts`.
- A skeleton-wide block (paragraph, heading, ...): `skeleton/src/blocks/`.
- Property tests: `skeleton/src/**/*.property.test.ts` (`.ts`, never `.tsx`: Kiro only links `.ts` files).
- Unit tests: `*.test.ts(x)` next to the code. End to end: `apps/<app>/e2e/`.
- Specs: `.kiro/specs/<folder>/` with folders `document-ops`, `editing-together`, `block-contract`,
  `pdf-pagination`, `durable-agent-stream`, `travel-itinerary`; one new spec folder per new app.

## The contract wins

`docs/architecture.md` is the contract. If code and the contract disagree, fix one of them in the same change.
Names, types, folder layout, versions and property titles come from it.
