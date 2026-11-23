---
inclusion: fileMatch
fileMatchPattern: ["skeleton/src/agent/**/*", "skeleton/src/client/**/*", "skeleton/src/db/**/*", "apps/*/app/api/**/*"]
---
# Agent runtime rules (durable, resumable, serverless)

Spec: `.kiro/specs/durable-agent-stream/`. Invariants in `skeleton/src/agent/README.md`. Promise 9: the run
survives a closed tab, a dropped connection and a function timeout. Promise 3: a reload never loses or
duplicates content.

## Workflow and steps

- **One turn is one Workflow run.** `POST /api/chats/[chatId]/messages` takes the turn lock on the chat row,
  stores the user message, starts the run **with ids only**, and returns the run's stream. Register the handoff
  with `after()` so a client disconnect cannot cancel it. One turn per chat at a time: 409 otherwise.
- The workflow function (`"use workflow"`) has **no env, no database, no Node built-ins**. It builds the
  `WorkflowAgent`, streams to `getWritable()` and calls steps.
- Every database, network or env access is in a `"use step"` function, in a **step-only module** (a module that
  contains only step functions; do not import `server-only` at its top).
- The model is a serializable `RegistryModel` handle, resolved inside the step from a registry installed in
  `instrumentation.ts`. **An API key never enters a durable payload.**
- **Always pass `stopWhen`.**
- Steps are retried. Every side effect is idempotent by `toolCallId`/`opId`. Use `FatalError` for errors that
  must not retry (turn superseded, document gone).

## The turn guard

- Every tool step checks that its turn still holds the chat's lock and no stop was requested, **inside the
  same transaction as the write**, never check-then-write. A write from a turn that is no longer active never
  lands (Property 4).

## The stream

- Each tool step calls `submitOps` and then writes one transient part per accepted submission:
  `{ type: 'data-doc-op', id: opId, data: Applied, transient: true }`.
- The stock UI transform drops `data-*` parts. Keep our own transform and keep its framing and index counting
  identical (`start`, `start-step`, `finish-step`, `finish` count as chunks).
- `startIndex` counts **UI chunks** the client already has. The listener replays the source from 0 and skips
  `startIndex` UI chunks. `GET /api/chats/[chatId]/stream` answers 204 when idle.
- The listener closes when the run is terminal; it must never hang on a dead run.
- The assistant message is saved **exactly once, by the workflow**, with the deterministic id `a-<turnId>`.
  Keep the stream open until it is saved (`sendFinish: false`, `preventClose: true`, close in a step).
- Stop: a hook resumes the workflow, which aborts the model and saves the partial reply; a cancel fallback
  follows. Only the stream route has `supportsCancellation`.

## Document tools

`write_blocks` (1 to 4 blocks, `after` id or null), `update_block` (sends `expectedV` = the revision the agent
last saw), `remove_block`, `move_block`, `read_document`. Results say what was accepted and rejected and why,
with the person's current block on a conflict. `prepareStep` adds a short note of blocks the person changed.
When the agent's change is rejected because the person edited the block, the agent keeps the person's version
and says so in one short line ("Kept your price: € 520").

## Tests

`AGENT_MODEL=mock:<script>` for every automated test. Property tests tag `durable-agent-stream`.
