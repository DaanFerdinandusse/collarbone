---
inclusion: always
---
# Tech stack (exact pins; contract section 3)

- pnpm 10.28.0 workspaces (no turborepo), Node >= 22.13, TypeScript `strict`. No `any` in exported types.
- AI: `ai` 7.0.180, `@ai-sdk/workflow` 2.0.112, `@ai-sdk/react` 4.0.185, `@ai-sdk/anthropic` 4.0.107,
  `workflow` 5.7.2. **Upgrade the AI packages only as one set.**
- `next` 16.4.6, `react`/`react-dom` 19.3.1, `@blocknote/core|react|mantine` 0.57.0, `zod` 4.6.7.
- `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `@neondatabase/serverless` 1.2.1, `@electric-sql/pglite` 0.5.17.
- `tailwindcss` 4.3.5, `lucide-react`.
- Tests: `vitest` 5.1.1, `fast-check` 4.11.0, `@fast-check/vitest` 0.5.0, `@playwright/test` 1.65.1,
  `mupdf` (tests only). PDF: `puppeteer-core` 25.11.0, `@sparticuz/chromium` 153.0.0 on Vercel.
- **Never install an `@blocknote/xl-*` package** (GPL). Collarbone is MIT.

## Libraries move fast: look them up, do not guess

The AI SDK, Workflow SDK, BlockNote and Next.js APIs changed recently. Before writing code against them, query
the docs server (Context7: `resolve-library-id`, then `query-docs`) for the pinned version above.

## Runtime rules that are easy to break

- Database: Postgres through Drizzle. `DATABASE_URL` set → `drizzle-orm/neon-serverless`; unset → PGlite in
  `.collarbone/pg`. Tests use in-memory PGlite. Ids are minted in JS. No LISTEN/NOTIFY.
- Agent: one turn = one Workflow run. Every DB, network or env access sits in a `"use step"` function in a
  step-only module. The model crosses the boundary as a `RegistryModel` handle; an API key never enters a
  durable payload. Always pass `stopWhen`.
- `AGENT_MODEL=mock:<script>` selects the scripted model; every automated test uses it (no key needed).
- Environment variables: `ANTHROPIC_API_KEY`, `AGENT_MODEL`, `DATABASE_URL`, `PDF_CHROME_PATH`.
  Never read, print or commit `.env` files.

## Commands

| Command | What |
|---|---|
| `pnpm typecheck` | TypeScript, all workspaces |
| `pnpm test` | property + unit tests (fast, no browser) |
| `pnpm test:blocks` | block contract tests, every registered block and fixture (needs a browser) |
| `pnpm test:pdf` | PDF tests (mupdf reads the produced file) |
| `pnpm test:e2e` | Playwright end to end with the mock model |

Testing rules live in the `testing` steering file.
