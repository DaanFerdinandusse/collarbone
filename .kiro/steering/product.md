---
inclusion: always
---
# Product: Collarbone

Collarbone is an MIT template for web apps where an AI agent and a person make **one document together**.
Agent chat on the left, the document on the right, with a Desktop / Mobile / PDF view switch.
The first app is Tidewell, a travel itinerary app (`apps/travel`); later apps (solar proposal, contractor quote)
are built on the same skeleton by adding blocks, starting from `pnpm new:app <name>`.

## Why it exists

These apps have known failure cases. Each one happened in a real app and is now a requirement in a spec under
`.kiro/specs/` with a property test. Change the template and the tests tell you what you broke.

## The nine promises (contract section 1; never weaken one)

1. A card never splits across two PDF pages, and no blank page appears. (`pdf-pagination`)
2. A placeholder block is never saved into the document. (`document-ops`)
3. A reload or reconnect never loses or duplicates content. (`document-ops`, `durable-agent-stream`)
4. A save never eats what you are typing or moves your caret. (`editing-together`)
5. One bad block from the agent never wipes the rest. (`document-ops`)
6. Editor placeholders and empty fields never show on the shared page or the PDF. (`block-contract`)
7. Long text wraps on mobile and PDF; nothing is cut off. (`block-contract`)
8. The agent never silently overwrites your edit. (`document-ops`, `editing-together`)
9. The agent's run survives a closed tab, a dropped connection and a function timeout. (`durable-agent-stream`)

## What a person can do

- Edit any block while the agent is still writing, except the one block the agent is writing right now
  (shown with a colored margin marker and an "Agent is writing" chip).
- Their edit always wins; the agent is told and says so ("Kept your price: € 520").
- Reload mid-stream and get the same document.

## Never claim

Character-level merging inside one paragraph, several people at once, presence of other people, offline
editing, shared undo. Do not build them and do not write copy that implies them.

## For a new profession you only add blocks

An app is a config file, a theme and a handful of block files, plus the thin scaffold `pnpm new:app` generates.
The skeleton stays untouched. See the `new-app` steering file and `docs/adding-a-block.md`.

The full contract: #[[file:docs/architecture.md]]
