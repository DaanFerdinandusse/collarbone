# Implementation Plan: durable-agent-stream

## Overview

Pure stream parts and transform first (Properties 1 and 2), then the chat store and turn guard, the steps and
tools, the workflow, the routes and the client session hook. Depends on `document-ops` (submitOps).

## Tasks

- [x] 1. Stream parts and transform
  - [x] 1.1 Define the stream part union, `assistantMessageIdFor` and `createChatUIChunkTransform` in `skeleton/src/agent/stream.ts`
    - _Requirements: 2.1, 3.2_
  - [x] 1.2 Write property test for resuming from any chunk index yields the same messages in `skeleton/src/agent/stream.property.test.ts`
    - **Property 1: Resuming from any chunk index yields the same messages**
    - **Validates: Requirements 2.1, 2.4**
  - [x] 1.3 Write property test for document operations survive the stream transform in `skeleton/src/agent/stream.property.test.ts`
    - **Property 2: Document operations survive the stream transform**
    - **Validates: Requirements 3.1, 3.2**

- [x] 2. Chat store and turn guard
  - [x] 2.1 Define `chats` and `chat_turns` in `skeleton/src/db/schema/chat.ts` (with the `files.chat_id` foreign key in `files.ts`) and implement `createChatStore` (lock, run id, save message, pending save, release, failed turn, stop flag, files) in `skeleton/src/db/chat-store.ts`
    - _Requirements: 1.1, 1.3, 4.1, 4.3_
  - [x] 2.2 Implement `turnGuard`, `assertTurnActive` and `TurnSupersededError` in `skeleton/src/db/turn-guard.ts`
    - _Requirements: 5.1, 5.2_

- [x] 3. Model, steps and tools
  - [x] 3.1 Implement the model choice (`agentModelRef`, `modelProblem`, providers `anthropic`, `openai`, `codex`) in `skeleton/src/agent/model.ts`, the `RegistryModel` handle in `registry-model.ts` and the Mock_Model (`defineMockScript`) in `skeleton/src/testing/mock-model.ts`
    - _Requirements: 6.1, 6.3_
  - [x] 3.2 Implement the step-only module (`loadTurnStep`, `documentToolStep` with `opId = turnId:toolCallId`, `changesNoteStep`, `persistTurnStep`, `markIdleStep`, `markFailedStep`, `closeTurnStreamStep`) in `skeleton/src/agent/steps.ts`, listed in `sideEffects` in `skeleton/package.json`
    - _Requirements: 3.1, 3.3, 5.1, 5.3, 6.4_
  - [x] 3.3 Implement the document tools (`write_blocks`, `update_block`, `remove_block`, `move_block`, `read_document`) in `skeleton/src/agent/tools.ts` and what they submit and report in `skeleton/src/agent/doc-tools.ts`
    - _Requirements: 3.3, 3.4_
  - [x] 3.4 Write property test for a write from a turn that is no longer active never lands in `skeleton/src/agent/turn.property.test.ts`
    - **Property 4: A write from a turn that is no longer active never lands**
    - **Validates: Requirements 5.1, 5.2, 5.3**

- [x] 4. Workflow and routes
  - [x] 4.1 Implement the workflow function with `stopWhen`, the stop hook, `prepareStep` with the changes note, the model-step resume and persistence in `skeleton/src/agent/workflow.ts`
    - _Requirements: 1.2, 4.1, 4.2, 4.3, 6.2_
  - [x] 4.2 Implement the POST, GET stream (204, 205, replay and skip), stop, chat snapshot, doc, ops, files and workspaces handlers in `skeleton/src/agent/routes.ts`, and `createWorkspaceApi` in `workspace.ts`
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.5_
  - [x] 4.3 Write property test for the assistant message is saved exactly once in `skeleton/src/agent/turn.property.test.ts`
    - **Property 3: The assistant message is saved exactly once**
    - **Validates: Requirements 4.1, 4.2, 4.3**
  - [x] 4.4 Write unit tests for 503, 409, duplicate and finished turn ids, 204 and 205, and stop with the Mock_Model in `skeleton/src/agent/routes.test.ts`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.2, 4.3_

- [x] 5. Client session
  - [x] 5.1 Implement the chat session hook (reconnect on reload, visibility and network return; 204 and 205 handling) in `skeleton/src/client/use-chat-session.ts` and `chat-transport.ts`
    - _Requirements: 2.3_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100.
- Each property test starts with `// Feature: durable-agent-stream, Property N: <title>`, copied from design.md.
- Every automated test uses `AGENT_MODEL=mock:<script>`; no test needs an API key.
- The end-to-end reliability scenarios (close tab, reload, two tabs, offline, double submit) are travel-itinerary task 6.
- The `useChatSession` hook has no unit test of its own; it is exercised by the e2e suite. A failed turn cannot be retried (regenerated) from the chat.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "3.3"] },
    { "id": 2, "tasks": ["1.3", "3.2"] },
    { "id": 3, "tasks": ["3.4", "4.1"] },
    { "id": 4, "tasks": ["4.2", "5.1"] },
    { "id": 5, "tasks": ["4.3", "4.4"] }
  ]
}
```
