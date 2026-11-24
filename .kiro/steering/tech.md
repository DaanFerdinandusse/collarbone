---
inclusion: always
---
# Tech stack (exact pins; contract section 3)

- pnpm 10.28.0 workspaces (no turborepo), Node >= 22.13, TypeScript `strict`. No `any` in exported types.
- AI: `ai` 7.0.180, `@ai-sdk/workflow` 2.0.112, `@ai-sdk/react` 4.0.185, `@ai-sdk/anthropic` 4.0.107,
  `@ai-sdk/openai` 4.0.122, `@ai-sdk/provider` 4.0.39, `workflow` 5.7.2. **Upgrade the AI packages only as one set.**
- `next` 16.4.6, `react`/`react-dom` 19.3.1, `@blocknote/core|react|mantine` 0.57.0, `zod` 4.6.7.
- `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `@neondatabase/serverless` 1.2.1, `@electric-sql/pglite` 0.5.17.
- `tailwindcss` 4.3.5 (in the apps; the skeleton's shell is plain CSS), `lucide-react`.
- Tests: `vitest` 5.1.1, `fast-check` 4.11.0, `@fast-check/vitest` 0.5.0, `@playwright/test` 1.65.1,
  `mupdf` (tests only). PDF: `puppeteer-core` 25.11.0, `@sparticuz/chromium` 153.0.0 on Vercel, `pdfjs-dist` in the
  dock's PDF view.
- **Never install an `@blocknote/xl-*` package** (GPL). Collarbone is MIT.

## Libraries move fast: look them up, do not guess

The AI SDK, Workflow SDK, BlockNote and Next.js APIs changed recently. Before writing code against them, query
the docs server (Context7: `resolve-library-id`, then `query-docs`) for the pinned version above.

## Runtime rules that are easy to break

- Database: Postgres through Drizzle. `DATABASE_URL` set → `drizzle-orm/neon-serverless`; unset → PGlite in
  `apps/<app>/.collarbone/pg` (`COLLARBONE_PGLITE_DIR` overrides the folder). Only one process may open a PGlite
  folder at a time. Tests use in-memory PGlite. Ids are minted in JS. No LISTEN/NOTIFY.
- Agent: one turn = one Workflow run. Every DB, network or env access sits in a `"use step"` function in a
  step-only module, and every step module is listed in `sideEffects` in `skeleton/package.json`. The model crosses
  the boundary as a `RegistryModel` handle; an API key never enters a durable payload. Always pass `stopWhen`.
- Never edit source files while a dev-server turn or an e2e run is in flight: the dev server recompiles the step
  bundle and the run's requests fail. Wait for the turn or the run to end.
- Never read, print or commit `.env` files.

## Environment variables (in `apps/<app>/.env.local`; all optional with the scripted model)

| Variable | What |
|---|---|
| `AGENT_MODEL` | `mock:<script>` selects the scripted model whatever the provider; every automated test uses it (no key). Otherwise the model id (unset: the provider's default). |
| `AGENT_PROVIDER` | `anthropic` (default; needs `ANTHROPIC_API_KEY`; default model `claude-opus-5-5`), `openai` (needs `OPENAI_API_KEY`) or `codex` (a ChatGPT subscription through the Codex CLI's sign-in). |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | The provider keys. |
| `CODEX_AUTH_FILE`, `CODEX_TOKEN_KEY` | Written by `pnpm codex:connect [app]` with `AGENT_PROVIDER=codex`: the sign-in file's path and a random key the app encrypts its copy of the tokens with (table `codex_credentials`; code in `skeleton/src/agent/codex/`). |
| `CODEX_AUTH_JSON` | The sign-in file's content, on a host without the file (instead of `CODEX_AUTH_FILE`). |
| `DATABASE_URL` | Postgres; unset → PGlite. |
| `PDF_CHROME_PATH` | The Chrome to print PDFs with; unset → the installed Chrome locally, `@sparticuz/chromium` on Vercel. |

With no usable provider and no `mock:` model, a prompt gets 503 with a message saying what to set.

## Commands

| Command | What |
|---|---|
| `pnpm typecheck` | TypeScript, all workspaces |
| `pnpm lint` | ESLint over the repository |
| `pnpm test` | unit and property tests (fast, no browser) |
| `pnpm test:blocks` | block contract tests, every app's registered blocks and fixtures (Chrome) |
| `pnpm test:pdf` | PDF tests (Chrome; mupdf reads the produced file) |
| `pnpm test:e2e` | Playwright end to end with the mock model, **travel app only**, needs port 3100 free |
| `pnpm new:app <name>` | a new app in `apps/<name>` (see the `new-app` steering file) |
| `pnpm codex:connect [app]` | points an app at a ChatGPT subscription |
| `pnpm dev:travel` | the travel app's dev server |

Testing rules and the suites' variables live in the `testing` steering file.
