---
inclusion: always
---
# Testing rules

The tests are the template's memory of every failure. Treat them as part of the product.

## Property tests are required

- In `tasks.md`, **never postfix a property-test task with `*`**. Property-test tasks are required tasks,
  in every spec, including specs you generate or regenerate.
- Every correctness property in a spec's `design.md` is implemented as exactly ONE property test.
- Library: fast-check 4.11.0 with vitest (`@fast-check/vitest` or `fc.assert`). Do not write a PBT library.
- **`numRuns` >= 100** for every property (`{ numRuns: 100 }` or more). Model-based tests use `fc.commands`
  with `fc.modelRun`, `fc.asyncModelRun` or `fc.scheduledModelRun`, or `fc.scheduler()` for interleavings. The block
  contract kit runs at least 100 generated cases per property over an app's registry (`max(30, ceil(100 / blocks))`
  per block); the PDF suite runs 400 documents per property and target.
- The tag comment sits directly above each property test, with the spec folder name, number and title copied
  exactly from `design.md` (and from contract section 12):

  ```ts
  // Feature: document-ops, Property 5: A repeated submission changes nothing
  ```
- Property test files end in `.property.test.ts`, or `.property.pdf.test.ts` in the PDF suite (never `.tsx`; Kiro
  links only `.ts` files to properties).

## Never weaken a test

- Never lower `numRuns`, narrow an arbitrary, add a `.skip`/`.only`, loosen an assertion or delete a fixture to
  make a test pass. Fix the code.
- If you believe a property itself is wrong, stop and say so, with the shrunk counterexample. Do not edit it.
- When fast-check reports a counterexample, paste the shrunk value and the seed in your reply, add it as a
  unit test or a fixture, then fix the code.

## The suites

| Command | Runs | Config | Variables |
|---|---|---|---|
| `pnpm test` | `skeleton/src/**/*.test.ts(x)` and `apps/*/**/*.test.ts(x)`, except the contract kit, `*.pdf.test.ts` and `e2e/` | `vitest.config.ts` | |
| `pnpm test:blocks` | the block contract kit, `skeleton/src/blocks/contract/**/*.test.ts(x)`, over every app under `apps/*` | `vitest.blocks.config.ts` | `APP=<name>` one app; `CONTRACT_SEED=<n>` replays a failure; `CONTRACT_RUNS=<n>` generated cases per block |
| `pnpm test:pdf` | `skeleton/src/print/**/*.pdf.test.ts`, over the skeleton's sample blocks and every app | `vitest.pdf.config.ts` | `APP=<name>` one app (skips the samples); `PDF_SEED=<n>` replays; `PDF_RUNS=<n>` documents per property (at least 100); failing PDFs go to `test-results/pdf/` |
| `pnpm test:e2e` | `apps/travel/e2e/*.spec.ts` only (`pnpm --filter travel test:e2e`) | `apps/travel/playwright.config.ts` | `E2E_REUSE=1` attaches to a server already on port 3100 and keeps its data |
| `pnpm test:live` | `skeleton/src/testing/live-probe.ts`: six scenarios with a real model against an app that is already running with a provider (no mock) | none | `--base <url>` (default `http://localhost:3100`), `--only write,revise,person,question,reload,stop`; uses model quota, so run it on request only |
| `pnpm test:smoke [app ...]` | `skeleton/src/testing/app-smoke.ts`: each app in a real browser with its `mock:<app>-demo` script (stream, ghosts gone, every block rendered, Mobile view not scrolling sideways, PDF view and route, read page, no browser errors) | none | starts each app itself on ports from 3610 with a fresh data folder; run it for a new or changed app: `pnpm test:smoke <app>` |

- `test:blocks` and `test:pdf` share one Chrome (from `PDF_CHROME_PATH`, else the installed Google Chrome).
  `COLLARBONE_APP` is accepted as an alias of `APP`.
- `test:e2e` starts `next dev` on port **3100** with `AGENT_MODEL=mock:travel-demo` and a fresh data folder
  (`COLLARBONE_PGLITE_DIR` and `WORKFLOW_LOCAL_DATA_DIR` under `apps/travel/.collarbone/e2e`); it uses the installed
  Chrome (`channel: 'chrome'`), 2 workers and takes about 5 minutes. Port 3100 must be free.
- **Never edit source files while an e2e run or a dev-server turn is in flight**: the dev server recompiles and the
  run's requests fail (ECONNRESET, a turn stuck). Wait until it ends.
- Another app gets end-to-end tests only by adding its own `playwright.config.ts`, `e2e/` and `test:e2e` script; run
  them with `pnpm --filter <app> test:e2e`.

## Which command for which change

| You changed | Run |
|---|---|
| anything | `pnpm typecheck`, `pnpm lint` |
| `skeleton/src/doc`, `client`, `editor`, `agent`, `db` | `pnpm test` |
| a block file, `skeleton/src/blocks`, `skeleton/src/ui`, a theme | `pnpm test` then `APP=<app> pnpm test:blocks` |
| `skeleton/src/print`, a block's `pdf` options | `APP=<app> pnpm test:pdf` |
| routes, chat, streaming, the whole flow | `pnpm test:e2e` (travel) |

Automated tests never call a real model: they use `AGENT_MODEL=mock:<script>`.

## Hooks that hold you to this

- When you create a `.tsx` file in `apps/<app>/blocks/`, a hook asks you to register the block, check its fixtures
  and run `pnpm typecheck` and the block contract tests. A new helper module (no `defineBlock` default export) needs
  none of that.
- When you save a file in `apps/<app>/blocks/` or in `skeleton/src/doc`, `blocks` or `print`, a hook runs `pnpm test`
  and stores the result in `.kiro/.cache/fast-tests.json`.
- When you finish a turn, the stop gate runs `pnpm typecheck` and `pnpm test` (it reuses the stored result when the
  working tree is the same). If they fail you keep working. After three failed attempts in a row the gate gives up
  (the CLI pushes back at most once per turn): then report exactly what still fails.
