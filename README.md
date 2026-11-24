# Collarbone

A template for web apps where an AI agent and a person write **one document together**. The chat is on the
left, the document on the right, with a Desktop / Mobile / PDF switch. The agent streams the document in as
structured blocks while the person edits any of them; the result is a shareable read page and a print-ready
PDF.

An app is a config file, a theme and a handful of block files. Everything else (the durable agent runtime,
the editor, streaming, locks, conflicts, the read page and the PDF) is the shared `skeleton/`. Three apps are
built on it:

| App | For | Built |
|---|---|---|
| `apps/travel` (Tidewell) | a travel advisor's itineraries, from a supplier's quote PDF | with the skeleton, as its reference app |
| `apps/quote` (Quotewell) | a building contractor's quotes | by Kiro, from one prompt |
| `apps/solar` (Amberline) | a solar installer's proposals | by Kiro, from one prompt |

The quote app's materials table was added afterwards in the Kiro IDE, from a spec Kiro wrote
(`.kiro/specs/quote-materials-table`), one **Start task** click per task.

The prompts given to Kiro and Kiro's own reports, including what in the template got in its way, are in
`docs/kiro-sessions/`.

## The promises

Each one is guarded by an automated test (see [Tests](#tests)).

1. A card never splits across two PDF pages, and no blank page appears.
2. A placeholder block is never saved into the document.
3. A reload or reconnect never loses or duplicates content.
4. A save never eats what you are typing or moves your caret.
5. One bad block from the agent never wipes the rest.
6. Editor placeholders and empty fields never show on the shared page or the PDF.
7. Long text wraps on mobile and PDF; nothing is cut off.
8. The agent never silently overwrites your edit.
9. The agent's run survives a closed tab, a dropped connection and a function timeout.

What it does not do, and does not claim: character-level merging inside one paragraph, several people editing
at once, presence, offline editing, shared undo.

## Quick start

Node 22.13 or later, pnpm 10, and Google Chrome (for the PDF and the browser tests).

```sh
git clone <this repository> collarbone
cd collarbone
pnpm install

# No key needed: a scripted model plays the demo (a five-day Lisbon to Porto itinerary).
AGENT_MODEL=mock:travel-demo pnpm dev:travel
```

Open <http://localhost:3000>, press **New document** and pick the first suggestion. The scripted model answers
the first message with the itinerary, the second ("Make day 3 slower") with a read and three changes, and the
third with a text answer.

With a real model, put your key in `apps/travel/.env.local` (see `apps/travel/.env.example`) and start it the
same way without `AGENT_MODEL`:

```sh
echo 'ANTHROPIC_API_KEY=...' > apps/travel/.env.local
pnpm dev:travel
```

`AGENT_PROVIDER` chooses the provider: `anthropic` (the default, needs `ANTHROPIC_API_KEY`, model
`claude-opus-5-5`), `openai` (needs `OPENAI_API_KEY`) or `codex`, a ChatGPT subscription through the Codex CLI's
sign-in: `pnpm codex:connect travel` writes `AGENT_PROVIDER=codex`, `CODEX_AUTH_FILE` and a random `CODEX_TOKEN_KEY`
to `apps/travel/.env.local` (on a host without the sign-in file, `CODEX_AUTH_JSON` carries its content; the tokens
are stored encrypted in the `codex_credentials` table). `AGENT_MODEL` names the model;
`AGENT_MODEL=mock:<script>` always selects the scripted model.

Locally the data lives in a PGlite database in `apps/travel/.collarbone/pg`; set `DATABASE_URL` to use Postgres
instead. Only one process may open the PGlite folder at a time.

## How it fits together

```
skeleton/src/
  doc/       the document: a flat list of blocks, operations, apply, replay, diff (pure)
  blocks/    defineBlock, defineApp, the registry, the block contract kit
  db/        Drizzle schema, PGlite or Postgres, the document and chat stores
  agent/     the durable agent: one turn is one Workflow run; routes, steps, document tools
  client/    useChatSession and useDocumentSession: messages, operations in and out, reconnects
  editor/    BlockNote from the registry, ghosts, locks, the person's edits as operations
  ui/        the workspace (chat, dock, view switch), home page, tokens and motion
  print/     the read-only renderer, print CSS, the PDF route (headless Chromium)
  testing/   the scripted model, PDF readers for the tests
apps/travel/ config, theme, nine blocks, a demo script, thin routes, end-to-end tests
apps/quote/  config, theme, five blocks (a totals block that adds up the line items), a demo script
apps/solar/  config, theme, six blocks (roof plan, production chart, payback curve), a demo script
.kiro/       what Kiro works from: steering, specs, hooks, agents, skills, MCP settings
```

`docs/architecture.md` is the contract: the document model, the runtime, the module seams and the correctness
properties. `docs/adding-a-block.md` is the block guide.

## Add a block

One file in `apps/<app>/blocks/`, registered in `collarbone.config.ts`:

```tsx
export default defineBlock({
  type: "stay",
  title: "Stay",
  agent: { whenToUse: "One hotel for one or more nights.", avoidWhen: "A restaurant or an activity." },
  schema: z.object({ name: z.string().min(1), nights: z.number().int().min(1) }),
  fixtures: { typical: { ... }, minimal: { ... }, extreme: { ... } },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 180 },
  Render({ data, mode, edit }) { ... },   // one render for edit, read and print
})
```

The editor block, the agent's tool schema and block catalog, the insert menu, the read page, the PDF and the
tests all follow from the registry. There is no test file per block: `pnpm test:blocks` and `pnpm test:pdf` run
over every registered block and fixture. The full guide, including how to mark fields so the tests can check
them, is in [docs/adding-a-block.md](docs/adding-a-block.md).

## Add an app

```sh
pnpm new:app solar
pnpm install
AGENT_MODEL=mock:solar-demo pnpm --filter solar exec next dev -p 3200
```

`new:app` copies the thin scaffold from `apps/travel` (route files, pages, layout, Next and Vercel config, the
server seam) and generates the app's own part: `collarbone.config.ts`, `theme.css`, one example block and a
scripted demo for the mock model. Then replace the example block with your own, choose the fonts in
`app/layout.tsx` (the skeleton reads four faces: display, sans, document and mono) and write `theme.css`
(document roles and fonts only; never the `--color-work-*` tokens).

What an app still carries beyond config, theme and blocks, and why:

| File | Why it is in the app |
|---|---|
| `app/**` route and page files | Next.js routes must live in the app; API routes re-export a skeleton handler, the read, print and PDF files call `createPrintApi(app)`. |
| `app/w/[docId]/app-workspace.tsx` | The config holds React renders and zod schemas, which cannot cross from a server page to a client component. |
| `app/layout.tsx` | `next/font` must be called in the app; it also orders the stylesheets. |
| `instrumentation.ts` | Installs the app for the workflow steps, registers the mock scripts, starts the Workflow world. |
| `next.config.ts`, `package.json` | `withWorkflow`, and packages that must not be bundled (PGlite, Chromium) resolve from the app. |
| `vercel.json` | Function durations per route, cancellation on the stream route. |
| `mock/*.ts`, `e2e/` | The app's scripted demo and its end-to-end tests are about its own content. |

## Tests

| Command | What runs | Needs |
|---|---|---|
| `pnpm typecheck` | TypeScript strict over the skeleton and every app | |
| `pnpm lint` | ESLint | |
| `pnpm test` | Unit and property tests (fast-check, 100+ runs each): document ops, client sync, the durable stream, the editor mapping, the chat parts, every app's config and demo script | |
| `pnpm test:blocks` | The block contract over every registered block, every fixture and generated variants: schema and storage, overflow at 390 and 1024 px and print width, no placeholders or empty fields in read and print, the same text everywhere | Chrome |
| `pnpm test:pdf` | Random documents printed to PDF and read back with mupdf: no split card, no blank page, nothing outside the page | Chrome |
| `pnpm test:e2e` | Playwright against the travel app with the scripted model: streaming, editing while the agent writes, conflicts, locks, reload, offline, closed tab, two tabs, stop, double submit, tool errors, replay, the PDF route | Chrome, port 3100 free |
| `pnpm test:live` | A real model against a running app, over HTTP: write, revise, the person's edit reaches the agent, a reply that leaves the document alone, reload mid-stream, stop. Each run uses model quota | The app running with a provider configured (`--base <url>`, default port 3100) |
| `pnpm test:smoke [app ...]` | Every app (or the named ones) in a real browser with its own scripted demo: the document streams in, no ghost is left, every block renders, the Mobile view does not scroll sideways, the PDF view and route work, the read page shows the document, no browser errors | Chrome; it starts each app itself on ports from 3610 |

`APP=travel` limits `test:blocks` and `test:pdf` to one app. Every automated test uses the scripted model
(`AGENT_MODEL=mock:<script>`), so none needs a key. The property tests carry
`// Feature: <spec>, Property N: <title>` tags that link them to the specs in `.kiro/specs/`.

## Deploy to Vercel

1. Create a project from this repository and set its **Root Directory** to `apps/<app>` (for example
   `apps/travel`).
2. Enable **Automatically expose System Environment Variables**.
3. Set the model (`ANTHROPIC_API_KEY`; or `AGENT_PROVIDER=openai` and `OPENAI_API_KEY`; or `AGENT_PROVIDER=codex`,
   `CODEX_AUTH_JSON` and `CODEX_TOKEN_KEY`), and `DATABASE_URL` to a Postgres database (Neon works). Optional:
   `AGENT_MODEL`.
4. Create the tables once: `DATABASE_URL=... pnpm db:migrate`.
5. Deploy. The PDF route uses `@sparticuz/chromium` on Vercel (`PDF_CHROME_PATH` overrides the browser); the
   stream route is the only one with `supportsCancellation` (`apps/<app>/vercel.json`).

The Vercel path has not been exercised end to end yet; see `docs/architecture.md` section 11.

## Built with

Built with Next.js, the Vercel AI SDK and Workflow, BlockNote, Drizzle, PGlite, Tailwind CSS, Playwright,
fast-check, puppeteer-core and mupdf (tests only). The travel photos were generated locally with Z-Image Turbo.
Kiro built `apps/quote` and `apps/solar` and wrote their specs; it works from the steering, specs, hooks, agents
and skills in `.kiro/`.

## License

[MIT](LICENSE) © 2026 Daan Ferdinandusse
