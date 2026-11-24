# skeleton/src/agent: the durable agent runtime

One turn is one Workflow run. The run keeps going when the tab closes, the connection drops or a
function times out; any tab re-attaches to the run's durable stream. `chats.messages` is the
transcript, the run stream is the live log, `documents` and `doc_ops` hold the document.
The runtime contract is in sections 6 and 13 of `docs/architecture.md`.

| File | Owns |
| --- | --- |
| `install.ts`, `runtime-global.ts` | `installCollarbone(app)`: the app, the model resolver, `loadDoc` and `loadFile` on `globalThis`, for step code that cannot import the app. |
| `workspace.ts` | `createWorkspaceApi(app)`: the routes plus `listWorkspaces`, `createWorkspace`, `loadWorkspace`. |
| `routes.ts` | Every route handler: prompt (lock, `start()`, stream), listener (204, 205, replay and skip), stop, chat snapshot, document and ops, files, workspaces. |
| `workflow.ts` | `agentTurn`, the `"use workflow"` function. Imports no app config and no block file. |
| `steps.ts` | Every `"use step"` function and nothing else (load the turn, document tools, the changes note, persist, release, close). Listed in the package's `sideEffects`. |
| `tools.ts` | The document tools built in the workflow from JSON Schema; envelope-only validation. |
| `doc-tools.ts` | What a tool call submits (ops, deterministic ids, `expectedV` from what the agent saw) and what the agent is told. |
| `stream.ts` | The run's part union, `createChatUIChunkTransform`, `assistantMessageIdFor`, `messageToUIChunks`. Pure. |
| `turn-stream.ts` | Reading a run's stream: the UI response, and the message `persistTurnStep` saves. |
| `turn-state.ts`, `heal.ts` | Run status decisions and lazy healing of a stale lock or a pending save. |
| `messages.ts`, `history.ts`, `prompt.ts` | Finalizing the saved reply, model history (attachments as `collarbone-file:` URLs), budgets, the system prompt and the changes note. |
| `model.ts`, `registry-model.ts` | `AGENT_PROVIDER` (`anthropic`, `openai` or `codex`) and `AGENT_MODEL` (the provider's default, or `mock:<script>`), and the serializable `RegistryModel` handle. |
| `codex/` | The `codex` provider: a ChatGPT subscription through the Codex CLI's sign-in. `token-store.ts` keeps the tokens encrypted in `codex_credentials` and refreshes them under a lease; `fetch.ts` and `wire.ts` turn the OpenAI provider's Responses request into the subscription endpoint's. Set up with `pnpm codex:connect`. |

## Invariants

- **The workflow sees data, never the app.** The load step returns the system prompt and each tool's
  input schema as JSON Schema; every tool body is a step that reaches the registry through the
  installed runtime. React and block files never enter the workflow bundle.
- **No key in a durable payload.** The model crosses steps as `RegistryModel` (`{ ref }` only) and is
  resolved inside the model step. Attachments cross as `collarbone-file:<id>` URLs; the model step
  loads the bytes.
- **The lock is `chats.active_turn_id`.** Taking it appends the user message and records the turn in
  one transaction. Same turn id while it runs: stream that run. After it finished: replay the saved
  reply (`x-chat-turn: replay`). Another turn: 409. Every turn write is conditional on the lock.
- **The handoff cannot be cancelled.** Lock, `start()` and run registration run as one promise
  registered with `after()`. Only the stream route has `supportsCancellation` (`vercel.json`).
- **A tool write lands only while its turn holds the lock and no stop was requested**, checked inside
  the write's own transaction (`turnGuard` as `submitOps`' guard). A refused write is a fatal error.
- **A retried tool step changes nothing.** `opId = <turnId>:<toolCallId>`, block ids are hashed from
  the opId, and the store answers a known opId with the stored result.
- **`expectedV` comes from what the agent has seen**, never from the model: the outline in the system
  prompt, tool results (`seeResult`, conflicts show the person's block) and `read_document`. The
  revisions live in a workflow variable, rebuilt from step results on every replay. The prepareStep
  note about the person's changes does not count as seen: the agent must read a block before it
  may change it, so a change the person just made is never overwritten blindly.
- **One `data-doc-op` per submission**, transient, written after the commit, also when every op was
  rejected (the client's seq stays dense). A retried step may write it again; the client applies
  entries by seq, so a duplicate changes nothing.
- **The reply is saved exactly once, by the workflow**, from its own stream up to a turn marker, with
  the id `a-<turnId>`. The stream stays open until the reply is saved and the lock released.
- **An interrupted model step resumes.** The model step runs once (`maxRetries: 0`); when a restart
  or a timeout cuts it off, the workflow continues the loop from that step's prompt. The retried
  step's `reset-step` chunk drops the partial output. `instrumentation.ts` must start the world
  (`(await getWorld()).start?.()`), or the local world never re-enqueues an interrupted run.
- **Stop is confirmed.** The stop route marks the chat, resumes the stop hook (the workflow aborts the
  model and saves the partial reply with `metadata.stopped`), and cancels after 15 s if needed.
- **Step modules do not import `server-only` at the top**: the workflow bundle strips step bodies and
  their imports, but a bare side-effect import would survive.

## Running it

```bash
AGENT_MODEL=mock:smoke pnpm --filter travel dev                                 # scripted model, no key
pnpm --filter @collarbone/skeleton exec tsx src/testing/runtime-probe.ts         # live probe (starts next dev on 3100)
pnpm --filter travel build && pnpm --filter @collarbone/skeleton exec tsx src/testing/runtime-probe.ts --start
```
