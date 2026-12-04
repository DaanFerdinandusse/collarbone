# Collarbone architecture

Collarbone is a template for web apps where an AI agent and a person make one document together.
Agent chat on the left, the document on the right, with a Desktop / Mobile / PDF view switch.
This file is the contract. If code and this file disagree, fix one of them in the same change.

## 1. The promises (each is guarded by a test, see section 9)

1. A card never splits across two PDF pages, and no blank page appears.
2. A placeholder block is never saved into the document.
3. A reload or reconnect never loses or duplicates content.
4. A save never eats what you are typing or moves your caret.
5. One bad block from the agent never wipes the rest.
6. Editor placeholders and empty fields never show on the shared page or the PDF.
7. Long text wraps on mobile and PDF; nothing is cut off.
8. The agent never silently overwrites your edit.
9. The agent's run survives a closed tab, a dropped connection and a function timeout.

## 2. Repository shape

```
collarbone/
  skeleton/            workspace package @collarbone/skeleton, exports TypeScript source (no build step)
    src/
      doc/             pure document core: types, ops, apply, replay, diff (no React, no I/O)
      blocks/          defineBlock, registry, built-in text block mapping, generic block test kit
      db/              Drizzle schema, driver switch (PGlite or Postgres), document store, chat store
      agent/           durable agent runtime: workflow, steps, tools, stream parts, route handlers
      client/          browser data layer: chat session hook, document session hook (ops in, ops out)
      editor/          BlockNote integration: schema from registry, ghosts, locks, human-op capture
      ui/              shell, chat, artifact dock, view switch, tokens.css, stream-reveal
      print/           read-only renderer, print stylesheet, PDF function
      testing/         mock model, fixtures, PDF helpers, e2e helpers
  apps/
    travel/            Next.js app: blocks/, theme.css, collarbone.config.ts, thin app/ routes
    (solar/, quote/    built later, with Kiro)
  .kiro/               specs, steering, hooks, agents, settings/mcp.json, skills
  docs/                this file, adding-a-block.md
```

**Rule: an app is a config file, a theme and a handful of block files.** Everything else is the skeleton.
App route and page files are thin: API routes re-export one skeleton handler each, the read, print and PDF files
call `createPrintApi(app)`, and the workspace page needs one client wrapper (section 13). If building an app needs a change in
`skeleton/`, that is a skeleton bug or a missing extension point: name it, do not work around it in the app.
`pnpm new:app <name>` copies the thin scaffold from `apps/travel` and generates the app's config, theme, one
example block and a mock script (`scripts/new-app.mjs`).

## 3. Stack (exact pins; upgrade the AI packages only as one set)

pnpm 10.28.0 workspaces (no turborepo), Node >= 22.13, TypeScript strict.
`ai` 7.0.180, `@ai-sdk/workflow` 2.0.112, `@ai-sdk/react` 4.0.185, `@ai-sdk/anthropic` 4.0.107, `@ai-sdk/openai` 4.0.122, `workflow` 5.7.2,
`next` 16.4.6, `react`/`react-dom` 19.3.1, `@blocknote/core|react|mantine` 0.57.0, `zod` 4.6.7,
`drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `@neondatabase/serverless` 1.2.1, `@electric-sql/pglite` 0.5.17,
`tailwindcss` 4.3.5, `vitest` 5.1.1, `fast-check` 4.11.0, `@fast-check/vitest` 0.5.0, `@playwright/test` 1.65.1,
`puppeteer-core` 25.11.0, `@sparticuz/chromium` 153.0.0, `mupdf` (tests only), `lucide-react`.
Never install an `@blocknote/xl-*` package (GPL). Collarbone is MIT.

## 4. The document

A document is a **flat, ordered list of blocks**. No nesting, no containers. A section (a day, a chapter) is
an ordinary marker block followed by its content.

```ts
// skeleton/src/doc/types.ts
type BlockId = string                 // nanoid; ids starting with "ghost-" are reserved and never stored
interface Block {
  id: BlockId
  type: string                        // "paragraph" | "heading" | "bullet" | "numbered" | "quote" | "divider" | a custom type
  data: unknown                       // text blocks: { text: InlineContent[], level? }; custom blocks: the block's zod output
  v: number                           // revision, +1 on every accepted change to this block
  by: 'agent' | 'human'               // who made the last accepted change
}
interface Doc { id: string; title: string; blocks: Block[]; seq: number }   // seq = last applied operation

type Op =
  | { kind: 'insert'; block: { id: BlockId; type: string; data: unknown }; after: BlockId | null }  // null = at the top
  | { kind: 'update'; id: BlockId; data: unknown; expectedV?: number }
  | { kind: 'remove'; id: BlockId; expectedV?: number }
  | { kind: 'move';   id: BlockId; after: BlockId | null }

interface Submission { opId: string; actor: 'agent' | 'human'; ops: Op[] }   // opId makes a retry harmless
interface Applied { seq: number; opId: string; actor: 'agent' | 'human'; ops: Op[] }  // what the log stores and the stream carries
```

`applyOps(doc, submission, registry) -> { doc, applied, rejected[] }` is **pure and deterministic**. Rules:

- **Per-op acceptance.** Each op is accepted or rejected on its own; a rejected op never blocks its siblings
  (promise 5). `rejected` carries the reason and, for conflicts, the current block.
- **Validation.** Custom block data is parsed with the block's zod schema. Invalid data rejects that op only.
  Nothing invalid and no default-filled stand-in is ever stored.
- **Ghost ids** are rejected from every actor (promise 2).
- **The person wins.** A human `update`/`remove` is always accepted if the block exists (`expectedV` ignored).
  An agent `update`/`remove` is accepted only when `expectedV === block.v`. Otherwise it is rejected with
  `conflict` and the current block, so the agent sees the person's version (promise 8).
- **The person wins per field, for the whole turn.** `applyOps` records on a person's `update` the top-level
  fields it changed (`changed`). When the agent updates a block, the fields the person changed since the turn
  began keep the person's value and the rest of the update lands; the tool result says which fields were kept.
  An update that would change nothing else, and a removal of such a block, are rejected as `conflict`. This
  holds also after the agent has read the block again: a full replacement written from an older view would
  otherwise put the old value back.
- **Missing anchor.** An agent insert after an unknown id is rejected (`anchor-missing`, with the document
  outline). A human insert after an unknown id goes to the end: a person's typing is never dropped.
- **Idempotent.** A submission whose `opId` is already in the log returns the stored result (promise 3).
- Block ids are unique; an insert with an existing id is rejected.

A document's display name (home page, workspace bar, read page, PDF file name) is `documentTitle(doc)`: its own
title, or else the first heading or custom block `title` field.

`replay(doc, applied[])` on the client applies log entries by `seq`: entries with `seq <= doc.seq` are skipped,
so replaying a stream from the start after a reload changes nothing twice.

### Storage

Postgres through Drizzle. One schema, two drivers chosen at runtime: `DATABASE_URL` set → `drizzle-orm/neon-serverless`
(Pool, real transactions); unset → `drizzle-orm/pglite` with a data folder (`.collarbone/pg`), one instance on
`globalThis`. Tests use in-memory PGlite. Ids are minted in JS. No LISTEN/NOTIFY, only transaction-scoped locks.

```
documents (id, title, blocks jsonb, seq int, created_at, updated_at)
doc_ops   (doc_id, seq, op_id unique per doc, actor, ops jsonb, rejected jsonb, turn_id null, created_at)
chats     (id, doc_id, messages jsonb, active_turn_id, active_run_id, stop_requested_at, pending_run_id, ...)
chat_turns(id, chat_id, status, ...)
files     (id, chat_id, name, media_type, bytes bytea, created_at)        -- attachments, max 10 MB
```

`submitOps(docId, submission)` runs in one transaction: `SELECT ... FOR UPDATE` the document row, call
`applyOps`, write the new blocks and seq, insert the log row. One document has one chat (v1).

## 5. Blocks: one file per block

```ts
// apps/travel/blocks/stay-card.tsx
export default defineBlock({
  type: 'stay',
  title: 'Stay',
  agent: {
    whenToUse: 'One hotel or lodging for one or more nights.',
    avoidWhen: 'A restaurant or an activity.',
  },
  schema: z.object({ name: z.string(), nights: z.number().int().min(1), ... }),
  fixtures: { typical: {...}, minimal: {...}, extreme: {...} },   // extreme = the worst realistic content
  pdf: { keepTogether: true, keepWithNext: false },
  skeleton: { minHeight: 180 },                                   // footprint reserved while it streams
  Render({ data, mode, edit, doc }) { ... },                      // one render: mode 'edit' | 'read' | 'print'
})
```

A block may read the whole document through `doc` (`doc.blocks`, in order, each `{ id, type, data }`), for content
that follows from other blocks: a totals block adds up the line-item tables above it. What can be computed is
computed in the render and never stored, so the agent cannot get it wrong and it follows the person's edits. A
block changes only its own data. `fixtureDoc` on the definition lists the blocks that stand before it when its
fixtures render in the contract tests.

- **One render for desktop, mobile and PDF.** Layout responds with CSS container queries on the container named
  `doc`, never viewport media queries. Mobile view = the same render inside a 390px frame. PDF = the same render
  on the print route. There is no second render tree.
- `edit` is present only in mode `edit` and only when the block is not locked: `edit.set(patch)` changes data,
  `edit.text(field)` gives an inline editable field. In `read` and `print`, empty optional fields render nothing
  (promise 6).
- The engine derives everything else from the registered list: the BlockNote block spec (custom data lives in one
  string prop `data`, JSON), the agent's tool schema (a discriminated union on `type`), the block catalog in the
  agent's system prompt (`title`, `whenToUse`, `avoidWhen`), the insert menu, the read and print renders, and the
  **block contract tests** (section 9), which run over every registered block's fixtures with no test file per block.
- An app registers blocks in `collarbone.config.ts`:
  `defineApp({ name, tagline?, agent: { role, instructions, starters? }, blocks: [cover, dayHeader, stay, ...] })`.
  The theme is `apps/<app>/theme.css` (section 13); `tagline` and `starters` feed the home page and the empty chat.

## 6. The agent runtime (durable, resumable, serverless)

See `skeleton/src/agent/README.md` for the runtime invariants.

- **One turn is one Workflow run.** `POST /api/chats/[chatId]/messages` takes the turn lock on the chat row,
  stores the user message, starts the run with ids only, and returns the run's stream. The handoff is registered
  with `after()` so a client disconnect cannot cancel it.
- The workflow function (`"use workflow"`) builds a `WorkflowAgent` and streams to `getWritable()`. Every database,
  network or env access is in a `"use step"` function in a step-only module. The model is passed as a serializable
  handle (`RegistryModel`), resolved inside the step from a registry installed in `instrumentation.ts`, so an API
  key never enters a durable payload. Always pass `stopWhen`.
- **Resume.** `GET /api/chats/[chatId]/stream?startIndex=n` re-attaches any tab to the active run (204 when idle).
  The client reconnects on reload, on visibility change and after a network drop. The assistant message is saved
  exactly once, by the workflow, with a deterministic id.
- **Stop.** A hook resumes the workflow, which aborts the model and saves the partial reply; a cancel fallback
  follows. One turn per chat at a time (409 otherwise).
- **Model.** `AGENT_PROVIDER` chooses the provider: `anthropic` (default, `ANTHROPIC_API_KEY`, model `claude-opus-5-5`),
  `openai` (`OPENAI_API_KEY`) or `codex` (a ChatGPT subscription through the Codex CLI's sign-in, set up with
  `pnpm codex:connect [app]`); `AGENT_MODEL` names the model. `AGENT_MODEL=mock:<script>` selects
  a scripted model from `skeleton/src/testing` that plays a fixed sequence of text and tool calls with delays;
  all automated tests use it, so they need no key and are deterministic.

### Document tools

| Tool | Input | Effect |
|---|---|---|
| `write_blocks` | `{ after: id \| null, blocks: [{ type, ...data }] }` (1 to 4 blocks per call) | insert ops |
| `update_block` | `{ id, data }` | update op with `expectedV` = the revision the agent last saw |
| `remove_block` / `move_block` | `{ id }` / `{ id, after }` | remove / move op |
| `read_document` | `{}` | outline with ids, types, revisions and a short text of each block, plus every block's full data |

Each tool body is a step: it calls `submitOps` and then writes one transient data part per submission (also when
every op was rejected) to
the run's stream: `{ type: 'data-doc-op', id: opId, data: Applied, transient: true }`. The tool result tells the
agent what was accepted and what was rejected and why, including the person's current version on a conflict.
The runtime tracks the revisions the agent has seen (from tool results and `read_document`). Before each step,
`prepareStep` adds a short note listing blocks the person changed since the agent's last step.

### How content streams into the document

1. The model streams the input of `write_blocks`. The client reads the partial tool input from the message part
   (`state: 'input-streaming'`) and shows one **ghost** per item: a placeholder card with the block's reserved
   footprint, filling in as fields arrive. Ghosts have ids `ghost-<toolCallId>-<i>`, live only in the client, and
   are swept on tool result, error, stream end and unmount.
2. The tool step commits the ops; `data-doc-op` arrives; the ghost is replaced in place by the real block.
3. After a reload the client loads the document (everything committed) and resumes the stream from its start:
   committed entries are skipped by `seq`, and partial tool input rebuilds the ghosts.

## 7. Editing together

- The editor stays editable during a turn. **Locked** = ghosts, and an existing block from the moment an
  `update_block`/`remove_block` call names it until that call's result. A locked block rejects user input
  (transaction filter) and renders without `edit`. It shows a colored margin marker and a small "Agent is writing" chip.
- **Human edits** are captured as ops by diffing the editor against a baseline (BlockNote default-filled props are
  normalised before comparing). They are debounced (400 ms), flushed on blur, on visibility change and before a
  turn starts, and posted to `POST /api/docs/[docId]/ops`. Programmatic editor writes are wrapped in a flag and
  never produce human ops.
- **Dirty blocks.** A block with unsent or in-flight human edits is dirty. An incoming agent op for a dirty block
  is not applied to the editor; the pending human op settles it on the server (the person wins), and the client
  then takes the server's block. The caret and scroll position are preserved across every programmatic write
  (promise 4).
- **Quiet editing.** A custom block marks the seats of its empty optional fields `data-edit-only` and controls laid
  over content `data-edit-overlay`; the editor shows them only while the person works in that block
  (`docs/adding-a-block.md` section 7). A click or a keystroke in the document holds the follow camera; the
  "Jump to latest" pill brings it back.
- Not in scope, and never to be claimed: character-level merging inside one paragraph, several people at once,
  presence of other people, offline editing, shared undo.

## 8. Views and PDF

- **Desktop / Mobile**: the editor at full width, or inside a 390px frame.
- **Read page** `/d/[docId]` and **print page** `/d/[docId]/print`: the read-only renderer (no BlockNote).
- **PDF**: `GET /api/docs/[docId]/pdf` loads the print page in headless Chromium (`puppeteer-core`; on Vercel
  `@sparticuz/chromium`, locally the installed Chrome) and returns `page.pdf({ printBackground, preferCSSPageSize })`.
  The PDF view in the dock shows that file. `keepTogether` → `break-inside: avoid` on a block-level wrapper
  (never a flex item); `keepWithNext` → `break-after: avoid`. A block taller than a page must declare where it
  may split.

## 9. Tests are part of the template

| Kind | Where | Runs |
|---|---|---|
| Property tests (fast-check, numRuns >= 100) | `skeleton/src/**/*.property.test.ts` (block contract: `skeleton/src/blocks/contract/`; PDF: `*.property.pdf.test.ts`) | `pnpm test` (block contract: `pnpm test:blocks`; PDF: `pnpm test:pdf`) |
| Unit tests | `*.test.ts(x)` next to the code | `pnpm test` |
| Block contract tests (every registered block, every fixture) | `skeleton/src/blocks/contract/` | `pnpm test:blocks` (needs a browser) |
| PDF tests (mupdf reads the produced file) | `skeleton/src/print/` | `pnpm test:pdf` |
| End to end (Playwright, mock model) | `apps/<app>/e2e/` | `pnpm test:e2e` |

Every property test starts with the comment `// Feature: <spec-folder>, Property N: <title>` so Kiro links it to
the spec. Property-test tasks in `tasks.md` are required tasks (no `*`).

Block contract tests, for each block and fixture: the schema parses the fixture; the render shows no horizontal
overflow at 390px and at 1024px, also with very long words; `read` and `print` modes show no placeholder text and
no empty field; desktop, mobile and print show the same text content. The PDF tests check that a `keepTogether`
block sits on one PDF page in a document of random length.

## 10. Design

Tokens, layout and motion live in `skeleton/src/ui/tokens.css`
(ivory paper, cocoa ink, and cedar accents; light only). Agent-work colours (`--color-work-*`) are fixed and never
themed, so "the agent is working" looks the same in every app. An app theme overrides document roles and fonts
only. Law: the **settled layout rule**: nothing jumps; streamed elements reserve their space and reveal in place.
Banned: grey-on-grey, SaaS blue, gradients, glass, glow, heavy shadows, nested cards, spinners where a reveal is
possible, raw JSON on screen.

## 11. Environment

`AGENT_PROVIDER` (optional, default `anthropic`), `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, or for `codex`
`CODEX_AUTH_FILE` (or `CODEX_AUTH_JSON`) and `CODEX_TOKEN_KEY`; `AGENT_MODEL` (optional), `DATABASE_URL` (optional
locally), `PDF_CHROME_PATH` (optional).
On Vercel: enable "Automatically expose System Environment Variables"; set the app's Root Directory to
`apps/<app>`; the stream route is the only one with `supportsCancellation`.

## 12. Specs and their correctness properties

Spec folders live in `.kiro/specs/`. Property tests carry the tag `// Feature: <folder>, Property N: <title>` with
exactly these folder names, numbers and titles.

**document-ops** (pure core, `skeleton/src/doc`)
1. One bad operation never blocks its siblings
2. A ghost id is never stored
3. The person's edit always lands
4. The agent cannot overwrite a version it has not seen
5. A repeated submission changes nothing
6. Block ids stay unique
7. Replay from any point converges

**editing-together** (`skeleton/src/doc`, `skeleton/src/client`, `skeleton/src/editor`)
1. Client and server converge under any interleaving
2. A value the person set survives until the person or an agent that read it changes it
3. Diffing a document against itself yields no operations
4. Applying a diff reproduces the target document
5. A dirty block is never overwritten on the client
6. A field the person changed during the agent's turn keeps the person's value

**block-contract** (`skeleton/src/blocks`)
1. Every fixture satisfies its schema and survives storage
2. No block overflows its container at any width
3. Read and print never show placeholders or empty fields
4. Desktop, mobile and print show the same text

**pdf-pagination** (`skeleton/src/print`)
1. A keep-together block is never split across pages
2. No page is blank
3. Nothing is painted outside the page

**durable-agent-stream** (`skeleton/src/agent`)
1. Resuming from any chunk index yields the same messages
2. Document operations survive the stream transform
3. The assistant message is saved exactly once
4. A write from a turn that is no longer active never lands

**travel-itinerary** (`apps/travel`): the first app. Its blocks are covered by block-contract; it adds no
properties of its own.

## 13. Module seams (who exports what)

Theme: an app's theme is `apps/<app>/theme.css` (CSS custom properties and fonts), imported by the app layout
after the skeleton tokens. `defineApp` has no theme option.

### Server (`@collarbone/skeleton/agent`, server only)

```ts
installCollarbone(app: AppConfig): void      // called from the app's instrumentation.ts; stores the app and the
                                             // model registry on globalThis so "use step" code can reach them
createWorkspaceApi(app: AppConfig): {
  routes: {
    messages: { POST }                       // app/api/chats/[chatId]/messages/route.ts
    stream:   { GET }                        // app/api/chats/[chatId]/stream/route.ts
    stop:     { POST }                       // app/api/chats/[chatId]/stop/route.ts
    doc:      { GET }                        // app/api/docs/[docId]/route.ts        ?since=<seq> returns log entries
    ops:      { POST }                       // app/api/docs/[docId]/ops/route.ts    human submissions (actor set here)
    files:    { POST, GET }                  // app/api/files/route.ts and app/api/files/[fileId]/route.ts
    chat:     { GET }                        // app/api/chats/[chatId]/route.ts       the healed chat snapshot
    workspaces: { POST }                     // app/api/workspaces/route.ts           a document and its chat (scripts, e2e)
  }
  listWorkspaces(): Promise<WorkspaceSummary[]>
  createWorkspace(input?: { title?: string }): Promise<{ docId: string; chatId: string }>
  loadWorkspace(docId: string): Promise<WorkspaceSnapshot | null>
}
interface WorkspaceSnapshot { doc: Doc; chatId: string; messages: ChatMessage[]; activeRunId: string | null }
```

The app holds one module `apps/<app>/collarbone.server.ts` (`export const api = createWorkspaceApi(app)`); every
API route file is a one-line re-export from it (the read, print and PDF files call `createPrintApi(app)`; the
workspace page renders a `"use client"` wrapper that passes the config to `<Workspace>`). The workflow function never imports the app config or a block file
(React must not enter the workflow bundle): a step returns the system prompt and the tool input schemas as JSON
Schema, the workflow builds the tools from those, and every tool body is a step that reaches the registry through
the installed app.

### Browser data layer (`@collarbone/skeleton/client`)

```ts
useChatSession(opts: { chatId: string; initialMessages: ChatMessage[]; resume: boolean }): ChatSession
interface ChatSession {
  messages: ChatMessage[]                 // UI messages; tool parts carry the partial input while it streams
  status: 'idle' | 'submitted' | 'streaming' | 'reconnecting' | 'offline' | 'error'
  error: string | null
  send(input: { text: string; fileIds?: string[] }): Promise<void>
  stop(): Promise<void>
  subscribeDocOps(listener: (entry: Applied) => void): () => void   // every data-doc-op, also when replayed
}

useDocumentSession(opts: { initialDoc: Doc; registry: Registry; chat: ChatSession }): DocumentSession
interface DocumentSession {
  doc: Doc                                // the client's view: server state plus unsent human edits
  ghosts: Ghost[]                         // from partial tool inputs; never part of doc
  lockedIds: ReadonlySet<BlockId>
  dirtyIds: ReadonlySet<BlockId>
  saveState: 'saved' | 'saving' | 'offline' | 'error'
  editLocal(blocks: BlockContent[]): void // the editor reports the person's current blocks
  flush(): Promise<void>
}
interface Ghost { id: BlockId; toolCallId: string; index: number; type: string; data: unknown; complete: boolean; after: BlockId | null }
```

`useChatSession` belongs to the agent runtime; `useDocumentSession` and everything in `editor/` belong to the
editor. The editor flushes human edits before `send`.

### Components

- `@collarbone/skeleton/editor`: `<DocumentEditor session={DocumentSession} registry={...} view="desktop" | "mobile" />`.
  It implements `BlockEdit` (`edit.set`, `edit.text`) for custom blocks.
- `@collarbone/skeleton/print`: `<DocumentView doc registry mode="read" | "print" />` (no BlockNote), `print.css`,
  `createPrintApi(app)` with `routes.pdf.GET`, and page components for the read and print pages.
- `@collarbone/skeleton/ui`: `tokens.css`, `<Workspace app snapshot />` (the two-pane page: chat, dock, view
  switch; it composes the sessions, the editor and the PDF view), `<Home app workspaces create />`, and the chat parts.

### Mock model (`@collarbone/skeleton/testing`)

```ts
defineMockScript(name: string, turns: MockTurn[], options?: { byMessage?: Record<string, MockTurn> }): MockScript
                                                                   // registered by name; AGENT_MODEL=mock:<name>
                                                                   // byMessage: a user message with exactly that
                                                                   // text plays its own turn (test scenarios)
type MockTurn = MockStep[]                                         // turn i answers the i-th user message
type MockStep =
  | { say: string; chunkMs?: number }
  | { tool: 'write_blocks' | 'update_block' | 'remove_block' | 'move_block' | 'read_document';
      input: unknown | ((ctx: { outline: OutlineItem[] }) => unknown); chunkMs?: number }
  | { wait: number }
```

The mock streams tool input in small chunks with `chunkMs` between them, so ghosts, reloads mid-stream and
edits during a write can be tested without a model.
