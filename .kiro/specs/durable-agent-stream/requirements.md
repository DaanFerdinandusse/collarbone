# Requirements Document

## Introduction

The agent's turn runs as a durable Workflow run on serverless functions. It must survive a closed tab, a dropped
connection and a function timeout; any tab must be able to re-attach to the running turn; and the document
operations the agent makes must reach the browser exactly once. This spec guards promises 3 and 9
(`docs/architecture.md`, sections 1 and 6). Code lives in `skeleton/src/agent`, with the chat store in
`skeleton/src/db` and the chat session hook in `skeleton/src/client`.

Facts behind it: serverless functions are cut off after a fixed time (300 s by default on the common host), and by
default the AI SDK aborts the model stream when the client disconnects.

## Glossary

- **Turn**: One user message and the agent's reply; one Workflow run.
- **Agent_Runtime**: The workflow function, its steps and tools in `skeleton/src/agent`.
- **Turn_Lock**: `chats.active_turn_id` (with `active_run_id`) on the chat row; one Turn per chat at a time.
- **Run_Stream**: The durable stream the workflow writes to with `getWritable()`.
- **UI_Chunk_Transform**: The transform from Run_Stream parts to AI SDK UI message chunks, including `data-doc-op` parts.
- **Listener**: `GET /api/chats/[chatId]/stream?startIndex=n`.
- **Chat_Session**: `useChatSession` in `skeleton/src/client/use-chat-session.ts`, which sends prompts, resumes the stream and reconnects.
- **Chat_Store**: The chat tables and `createChatStore` in `skeleton/src/db/chat-store.ts`.
- **Tool_Step**: A `"use step"` function that performs one document tool call.
- **Mock_Model**: The scripted model selected by `AGENT_MODEL=mock:<script>` (`skeleton/src/testing/mock-model.ts`).
- **Model_Provider**: The real model behind a Turn, chosen by `AGENT_PROVIDER`: `anthropic` (the default), `openai` or `codex`.

## Requirements

### Requirement 1

**User Story:** As a person, I want the agent to keep working when I close the tab or my connection drops, so that I never lose a turn.

#### Acceptance Criteria

1. WHEN `POST /api/chats/[chatId]/messages` receives a prompt, THE Agent_Runtime SHALL take the Turn_Lock, store the user message, start the run with ids only and return the run's stream, with the handoff registered through `after()`.
2. WHILE a Turn runs, THE Agent_Runtime SHALL continue the run when the client disconnects or the POST function ends.
3. IF a prompt arrives while another Turn holds the Turn_Lock, THEN THE Agent_Runtime SHALL respond with status 409.
4. WHEN the same Turn id is submitted twice while its run is active, THE Agent_Runtime SHALL stream the same run and start no second run.
5. WHEN a Turn id whose run has finished is submitted again, THE Agent_Runtime SHALL replay the saved reply and start no run.
6. IF no Model_Provider is usable and `AGENT_MODEL` does not name a mock script, THEN THE Agent_Runtime SHALL respond with status 503 and a message saying what to set, and take no Turn_Lock.

### Requirement 2

**User Story:** As a person who reloads or opens a second tab, I want to re-attach to the running turn from where I am, so that I see every message exactly once.

#### Acceptance Criteria

1. WHEN the Listener receives `startIndex = n` for a running Turn, THE Listener SHALL replay the Run_Stream from its start through the UI_Chunk_Transform and skip the first n UI chunks.
2. WHEN the Listener receives a request for a chat with no running Turn, THE Listener SHALL respond with status 204, and WHEN the request is bound to a run that is no longer the chat's active run, THE Listener SHALL respond with status 205.
3. WHEN the page reloads, the tab becomes visible or the network comes back, THE Chat_Session SHALL reconnect to the Listener, replaying from chunk 0 after a reload and passing the number of UI chunks it already holds on a mid-stream reconnect.
4. FOR ALL Run_Streams and every n, the UI chunks before n followed by the Listener's response for `startIndex = n` SHALL produce the same UI messages as the full stream (round trip).
5. WHEN a Turn reaches a terminal state, THE Listener SHALL close the response.

### Requirement 3

**User Story:** As a person, I want the agent's document changes to arrive on the same stream as its words, so that the document and the chat never disagree.

#### Acceptance Criteria

1. WHEN a Tool_Step commits a Submission, including one whose ops were all rejected, THE Tool_Step SHALL write one transient part `{ type: 'data-doc-op', id: opId, data: Applied, transient: true }` to the Run_Stream after the commit.
2. THE UI_Chunk_Transform SHALL pass every `data-doc-op` part through unchanged, in order, counting framing chunks exactly as the AI SDK transport does.
3. WHEN a Tool_Step finishes, THE Agent_Runtime SHALL return to the model what was accepted, what was rejected and why, including the person's current Block on a conflict.
4. IF an `update_block` call names a type different from the stored Block's type, THEN THE Tool_Step SHALL reject it with reason `type-mismatch` and the current Block.

### Requirement 4

**User Story:** As a person, I want the agent's reply saved once, so that a reload never shows it twice or loses it.

#### Acceptance Criteria

1. THE Agent_Runtime SHALL save the assistant message of a Turn exactly once, from the workflow, with the id `a-<turnId>`.
2. WHILE the assistant message is not yet saved, THE Agent_Runtime SHALL keep the Run_Stream open.
3. WHEN the person stops a Turn, THE Agent_Runtime SHALL abort the model, save the partial reply with `metadata.stopped = true` and release the Turn_Lock, and SHALL cancel the run 15 s after the stop request if the run has not ended.

### Requirement 5

**User Story:** As a person, I want writes from a superseded or stopped turn to be ignored, so that an old run never changes my document after I moved on.

#### Acceptance Criteria

1. WHEN a Tool_Step writes, THE Tool_Step SHALL check, inside the same database transaction as the write, that its Turn still holds the Turn_Lock and that no stop was requested.
2. IF the Turn no longer holds the Turn_Lock or a stop was requested, THEN THE Tool_Step SHALL write nothing and fail with a non-retryable error.
3. WHEN a Tool_Step is retried, THE Tool_Step SHALL reuse the same `opId` derived from the tool call id, so that the retry changes nothing.

### Requirement 6

**User Story:** As a developer, I want the runtime to be safe and testable by default, so that secrets never leak and tests need no key.

#### Acceptance Criteria

1. THE Agent_Runtime SHALL pass the model as a serializable `RegistryModel` handle and keep every API key, token and attachment's bytes out of durable payloads.
2. THE Agent_Runtime SHALL pass `stopWhen` to every agent stream.
3. WHERE `AGENT_MODEL` starts with `mock:`, THE Agent_Runtime SHALL use the Mock_Model, which plays a fixed sequence of text and tool calls with delays and needs no API key.
4. THE Agent_Runtime SHALL perform every database, network and environment access inside a `"use step"` function in a step-only module.
