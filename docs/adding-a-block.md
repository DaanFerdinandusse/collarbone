# Adding a block

For a new profession you only add blocks. A block is **one file**; the skeleton stays untouched. This page is the
human-readable version of the block contract (`docs/architecture.md`, section 5; Kiro reads the same rules from
`.kiro/steering/blocks.md`).

## 1. Write the file

`apps/<app>/blocks/<kebab-name>.tsx`:

```tsx
import { defineBlock } from '@collarbone/skeleton/blocks'
import { z } from 'zod'

export default defineBlock({
  type: 'stay',
  title: 'Stay',
  agent: {
    whenToUse: 'One hotel or lodging for one or more nights.',
    avoidWhen: 'A restaurant or an activity.',
  },
  schema: z.object({
    name: z.string().min(1),
    nights: z.number().int().min(1),
    roomType: z.string().optional(),
  }),
  fixtures: {
    typical: { name: 'Hotel Tugu Lombok', nights: 3, roomType: 'Garden suite' },
    minimal: { name: 'Pension Lis', nights: 1 },
    extreme: { name: 'Schlosshotel Kronberg (Hotel Friedrichshof) Kronberg im Taunus', nights: 21, roomType: 'Donnersmarckstrasse-Panoramasuite-mit-Gartenzugang-und-Kamin' },
  },
  pdf: { keepTogether: true, keepWithNext: false },
  skeleton: { minHeight: 180 },
  Render({ data, mode, edit }) {
    /* one render for edit, read and print */
  },
})
```

| Part | What it is for |
|---|---|
| `type` | The block's id in the document, camelCase, unique in the app. |
| `title` | The name in the insert menu and in the agent's block catalog. |
| `agent.whenToUse`, `agent.avoidWhen` | One sentence each; the agent's system prompt lists them for every block. |
| `schema` | A strict zod object. The agent's tool, storage and validation all come from it. |
| `fixtures` | `typical`, `minimal` (required fields only) and `extreme` (the worst realistic content). |
| `pdf` | `keepTogether` keeps the block on one PDF page; `keepWithNext` keeps it with the next block; `splitAt` (a CSS selector, e.g. rows) says where a block taller than a page may break. |
| `skeleton.minHeight` | The space reserved while the block streams in, so nothing jumps. |
| `Render` | One render for desktop, mobile and PDF. |

## 2. Register it

Import it in `apps/<app>/collarbone.config.ts` and add it to `blocks: [...]`. That is all: the editor block, the
agent's tool schema and catalog, the insert menu, the read page, the PDF and the tests follow from the registry.

## 3. The rules the tests check

- **Schema.** No `z.any()`. Required fields only where the block makes no sense without them. Lists have a
  maximum. No defaults that invent content: nothing default-filled is ever stored.
- **Fixtures.** Every fixture parses. `extreme` holds the longest real names you have seen, a 90-character word
  without spaces, the maximum list length and every optional field filled.
- **One render.** Layout responds to the container named `doc` (`@container doc (max-width: 560px)`), never to
  the viewport. Mobile is the same render in a 390 px frame; the PDF is the same render on the print page.
- **Editing.** `edit` exists only in mode `edit` and only when the agent is not writing this block. Use
  `edit.text(field)` for inline text and `edit.set(patch)` for the rest.
- **Read and print.** An empty optional field renders nothing: no label, no dash, no placeholder. An empty block
  renders nothing.
- **Wrapping.** Long text wraps (`overflow-wrap: anywhere`, `min-width: 0` on grid and flex children). No
  ellipsis, no `nowrap` on typed text.
- **Look.** Tokens only (`var(--color-*)`, `var(--font-*)`); never the agent-work colours. Fields carry
  `data-assemble="1".."7"` in reading order for the reveal.

## 4. Verify

```
pnpm typecheck
pnpm test          # schema, fixtures, round trip
pnpm test:blocks   # overflow at 390 and 1024 px, no placeholders, same text everywhere (needs a browser)
pnpm test:pdf      # when the block sets pdf options or can be tall
```

There is no test file per block: the block contract tests run over every registered block and every fixture.

## 5. In Kiro

- Ask Kiro to add the block, or use the `block-builder` agent. The `blocks` steering file loads as soon as a block
  file is opened.
- When Kiro creates the file, a hook asks it to register the block, check the fixtures and run the block tests.
  When Kiro saves a block file, a hook runs the fast tests; when it finishes a turn, the stop gate keeps it working
  until typecheck and tests are green (it gives up after three failing attempts and reports).
- Then run the `breaker` agent on the block: it adds the worst content it can invent as extra fixtures and reports
  what broke.
- If the block seems to need a change in `skeleton/`, the skeleton is missing an extension point. Kiro is blocked
  from editing `skeleton/` unless you start it with `COLLARBONE_EDIT_SKELETON=1`; name the gap instead.
