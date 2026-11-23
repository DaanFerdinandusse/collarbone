# Implementation Plan: durable-agent-stream

## Overview

Pure stream parts and transform first (Properties 1 and 2), then the chat store and turn guard, the steps and
tools, the workflow, the routes and the client session hook. Depends on `document-ops` (submitOps).

## Tasks

- [ ] 1. Stream parts and transform
  - [ ] 1.1 Define the stream part union, `assistantMessageIdFor` and `createChatUIChunkTransform` in `skeleton/src/agent/stream.ts`
    - _Requirements: 2.1, 3.2_
  - [ ] 1.2 Write property test for resuming from any chunk index yields the same messages
    - **Property 1: Resuming from any chunk index yields the same messages**
    - **Validates: Requirements 2.1, 2.4**
  - [ ] 1.3 Write property test for document operations survive the stream transform
    - **Property 2: Document operations survive the stream transform**
    - **Validates: Requirements 3.1, 3.2**

- [ ] 2. Chat store and turn guard
  - [ ] 2.1 Define `chats`, `chat_turns` and `files` in the Drizzle schema and implement lock, run id, save message, release and stop flag in `skeleton/src/db/chat-store.ts`
    - _Requirements: 1.1, 1.3, 4.1, 4.3_
  - [ ] 2.2 Implement `withTurnGuard` and `TurnSupersededError` in `skeleton/src/db/turn-guard.ts`
    - _Requirements: 5.1, 5.2_

- [ ] 3. Model, steps and tools
  - [ ] 3.1 Implement the `RegistryModel` handle and the Mock_Model in `skeleton/src/agent/model.ts` and `skeleton/src/testing/mock-model.ts`
    - _Requirements: 6.1, 6.3_
  - [ ] 3.2 Implement the step-only module (tool steps with `opId = turnId:toolCallId`, persist, release, close) in `skeleton/src/agent/steps.ts`
    - _Requirements: 3.1, 3.3, 5.1, 5.3, 6.4_
  - [ ] 3.3 Implement the document tools (`write_blocks`, `update_block`, `remove_block`, `move_block`, `read_document`) and `prepareStep` in `skeleton/src/agent/tools.ts`
    - _Requirements: 3.3_
  - [ ] 3.4 Write property test for a write from a turn that is no longer active never lands
    - **Property 4: A write from a turn that is no longer active never lands**
    - **Validates: Requirements 5.1, 5.2, 5.3**

- [ ] 4. Workflow and routes
  - [ ] 4.1 Implement the workflow function with `stopWhen`, the stop hook and persistence in `skeleton/src/agent/workflow.ts`
    - _Requirements: 1.2, 4.1, 4.2, 4.3, 6.2_
  - [ ] 4.2 Implement the POST, GET stream (204, replay and skip), stop and snapshot handlers in `skeleton/src/agent/routes.ts`
    - _Requirements: 1.1, 1.3, 1.4, 2.1, 2.2, 2.5_
  - [ ] 4.3 Write property test for the assistant message is saved exactly once
    - **Property 3: The assistant message is saved exactly once**
    - **Validates: Requirements 4.1, 4.2, 4.3**
  - [ ] 4.4 Write unit tests for 409, duplicate turn id, 204 and stop with the Mock_Model in `skeleton/src/agent/routes.test.ts`
    - _Requirements: 1.3, 1.4, 2.2, 4.3_

- [ ] 5. Client session
  - [ ] 5.1 Implement the chat session hook (reconnect on reload, visibility and network return; 204 handling) in `skeleton/src/client/use-chat-session.ts`
    - _Requirements: 2.3_

- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required in this project (no `*`); each runs with `numRuns` >= 100.
- Each property test starts with `// Feature: durable-agent-stream, Property N: <title>`, copied from design.md.
- Every automated test uses `AGENT_MODEL=mock:<script>`; no test needs an API key.
- The end-to-end reliability scenarios (close tab, reload, two tabs, offline, double submit) are travel-itinerary task 6.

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
