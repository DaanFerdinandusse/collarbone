---
inclusion: fileMatch
fileMatchPattern: ["skeleton/src/agent/**/*", "skeleton/src/client/**/*", "skeleton/src/db/**/*", "skeleton/src/testing/**/*", "apps/*/app/api/**/*", "apps/*/mock/**/*", "apps/*/instrumentation.ts"]
---
# Agent runtime rules (durable, resumable, serverless)

Spec: `.kiro/specs/durable-agent-stream/`. File map and invariants: `skeleton/src/agent/README.md`. Promise 9: the
run survives a closed tab, a dropped connection and a function timeout. Promise 3: a reload never loses or
duplicates content.

## Workflow and steps

- **One turn is one Workflow run.** `POST /api/chats/[chatId]/messages` takes the turn lock on the chat row,
  stores the user message, starts the run **with ids only**, and returns the run's stream. The handoff is
  registered with `after()` so a client disconnect cannot cancel it. One turn per chat at a time: 409 otherwise.
  The same turn id while it runs streams that run; after it finished, the saved reply is replayed.
- The workflow function `agentTurn` (`"use workflow"`, `workflow.ts`) has **no env, no database, no Node
  built-ins**, and never imports the app config or a block file. The load step returns the system prompt and each
  tool's input schema as JSON Schema; the workflow builds the tools from those; every tool body is a step that
  reaches the registry through the runtime `installCollarbone(app)` put on `globalThis`.
- Every database, network or env access is in a `"use step"` function, in a **step-only module** (`steps.ts`: only
  step functions; do not import `server-only` at its top).
- **Every step module is listed in `sideEffects` in `skeleton/package.json`** (now `./src/agent/steps.ts` and
  `**/*.css`). A step module missing there is silently dropped from the step bundle and every step fails with "Step
  function not registered". Restart `next dev` after adding a step or workflow file.
- The model is a serializable `RegistryModel` handle (`{ ref }`), resolved inside the model step. **An API key never
  enters a durable payload**; attachments cross as `collarbone-file:<id>` URLs and the model step loads the bytes.
- **Always pass `stopWhen`** (at most 40 model steps per turn).
- Steps are retried. Every side effect is idempotent by `toolCallId`/`opId` (`opId = <turnId>:<toolCallId>`, block
  ids hashed from the opId). Use `FatalError` for errors that must not retry (turn superseded, document gone).
- A model step runs once (`maxRetries: 0`); when a restart or a timeout cuts it off, the workflow continues the loop
  from that step's prompt, at most 3 times. The app's `instrumentation.ts` must run `(await getWorld()).start?.()`,
  or the local world never re-enqueues an interrupted run.

## The turn guard

- Every tool write checks that its turn still holds the chat's lock and no stop was requested, **inside the same
  transaction as the write** (`turnGuard(turn)` passed as the `guard` option of `submitOps`), never
  check-then-write. A write from a turn that is no longer active never lands (Property 4).

## The stream

- Each tool step calls `submitOps` and then writes one transient part per submission, also when every op was
  rejected (so the client's `seq` stays dense): `{ type: 'data-doc-op', id: opId, data: Applied, transient: true }`.
  A retried step may write it twice; the client applies entries by `seq`, so a duplicate changes nothing.
- The stock UI transform drops `data-*` parts. Keep our own transform (`createChatUIChunkTransform` in `stream.ts`)
  and keep its framing and index counting identical (`start`, `start-step`, `finish-step`, `finish` count as chunks).
- `startIndex` counts **UI chunks** the client already has. The listener replays the source from 0 and skips
  `startIndex` UI chunks. `GET /api/chats/[chatId]/stream` answers 204 when idle and 205 when the request is bound
  (header `x-chat-run-id`) to a run that is no longer the chat's active run. A client resume after a reload replays
  from chunk 0; only the transport's own mid-stream reconnects use `startIndex > 0`.
- The listener closes about 1.5 s after the run is terminal; it must never hang on a dead run.
- The assistant message is saved **exactly once, by the workflow**, with the deterministic id `a-<turnId>`.
  Keep the stream open until it is saved (`sendFinish: false`, `preventClose: true`, close in a step).
- Stop: the stop route marks the chat, a hook resumes the workflow, which aborts the model and saves the partial reply
  with `metadata.stopped`; a cancel follows after 15 s if the run has not ended. Only the stream route has
  `supportsCancellation` (`apps/<app>/vercel.json`).

## Routes (`createWorkspaceApi(app).routes`)

`messages.POST`, `stream.GET`, `stop.POST`, `chat.GET` (the healed chat snapshot), `doc.GET` (`?since=<seq>` returns
log entries), `ops.POST` (human submissions; the actor is forced to `human`), `files.POST`/`files.GET` (PDF or
PNG/JPEG/GIF/WebP up to 10 MB; 413 and 415 otherwise), `workspaces.POST` (a document and its chat, for scripts and
e2e). The app's route files re-export them in one line each from `collarbone.server.ts`.

## Document tools

`write_blocks` (1 to 4 blocks, `after` id or null), `update_block` (sends `expectedV` = the revision the agent last
saw, never one from the model; a different `type` is refused with `type-mismatch`), `remove_block`, `move_block`,
`read_document` (the outline plus every block's full data). Results say what was accepted and rejected and why, with
the person's current block on a conflict. Before each model step `prepareStep` adds a `<document_changes>` note of
blocks the person changed; the note does not count as seen, so the agent must read a block before it changes it.
When the agent's change is rejected because the person edited the block, the agent keeps the person's version and
says so in one short line ("Kept your price: € 520").
Fields the person changed since the turn began keep the person's value in every agent `update_block` of that turn
(the rest of the update lands; the tool result lists them under `kept`), and such a block is not removed. The
step reads them from the log since `startSeq` (`personChangedFields`); `planSubmission` applies the rule.

## Model

`AGENT_PROVIDER` chooses the provider: `anthropic` (default, `ANTHROPIC_API_KEY`, model `claude-opus-5-5`), `openai`
(`OPENAI_API_KEY`) or `codex` (a ChatGPT subscription through the Codex CLI's sign-in; `pnpm codex:connect [app]`
writes `AGENT_PROVIDER=codex`, `CODEX_AUTH_FILE` and a random `CODEX_TOKEN_KEY` to `apps/<app>/.env.local`;
`CODEX_AUTH_JSON` carries the sign-in file's content on a host without the file; tokens are stored encrypted in the
`codex_credentials` table; code in `skeleton/src/agent/codex/`). `AGENT_MODEL` names the model, and
`AGENT_MODEL=mock:<script>` selects the scripted model whatever the provider.

## Mock scripts and tests

`AGENT_MODEL=mock:<script>` for every automated test. A script is
`export default defineMockScript(name, turns, { byMessage? })` in `apps/<app>/mock/<name>.ts`, imported in
`instrumentation.ts`. Turn i answers the i-th user message; `byMessage` maps an exact message text to its own turn at
any position. Steps: `{ say, chunkMs? }`, `{ tool, input | (ctx) => input, chunkMs? }`, `{ wait: ms }`. A model call
ends after a run of consecutive tool steps; `ctx.outline` is the document read when that call starts and `ctx.note`
the changes note that came with it. Append with `after: ctx.outline.at(-1)?.id ?? null`. Property tests tag
`durable-agent-stream`.
