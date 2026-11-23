---
inclusion: fileMatch
fileMatchPattern: ["apps/*/blocks/**/*.tsx", "apps/*/blocks/**/*.ts", "skeleton/src/blocks/**/*.tsx", "skeleton/src/blocks/**/*.ts", "apps/*/collarbone.config.ts"]
---
# Block contract: for a new profession you only add blocks

A document is a flat, ordered list of blocks. Text blocks (paragraph, heading, bullet, numbered, quote,
divider) come from the skeleton. Everything profession-specific is a **custom block**, and each custom block is
**one file**. The skeleton stays untouched: if a block needs something the skeleton does not offer, stop and
name the missing extension point instead of editing `skeleton/`.

## The file

`apps/<app>/blocks/<kebab-name>.tsx`, default export:

```tsx
import { defineBlock } from '@collarbone/skeleton/blocks'
import { z } from 'zod'

export default defineBlock({
  type: 'stay',                                  // camelCase, unique in the app, never starts with "ghost"
  title: 'Stay',                                 // shown in the insert menu and the agent's block catalog
  agent: {
    whenToUse: 'One hotel or lodging for one or more nights.',
    avoidWhen: 'A restaurant or an activity.',
  },
  schema: z.object({ name: z.string().min(1), nights: z.number().int().min(1), note: z.string().optional() }),
  fixtures: { typical: {...}, minimal: {...}, extreme: {...} },
  pdf: { keepTogether: true, keepWithNext: false },   // + splitAt: '.row' for blocks taller than a page
  skeleton: { minHeight: 180 },                  // footprint reserved while it streams
  Render({ data, mode, edit }) { ... },          // mode: 'edit' | 'read' | 'print'
})
```

Then add it to `blocks: [...]` in `apps/<app>/collarbone.config.ts`. Nothing else: the engine derives the
BlockNote spec, the agent's tool schema, the agent's block catalog, the insert menu, the read and print renders
and the block contract tests from the registered list. There is no test file per block.

## Schema rules

- A `z.object` with the fields the person would recognise. Never `z.any()`, `z.unknown()` or `.passthrough()`.
- Required fields are the ones without which the block makes no sense; everything else `.optional()`.
- Lists have `.max(n)`; strings that a person reads have `.min(1)` when required. No defaults that invent
  content (`.default('Untitled')` is forbidden: nothing default-filled is ever stored).
- Money is a number plus a currency code, formatted only in the render.

## Fixtures

- `typical`: what a real document holds. `minimal`: only the required fields.
- `extreme`: **the worst realistic content**: the longest names you have seen, a 90-character unbroken word,
  the maximum list length, every optional field filled. This is what catches overflow and page splits.
- Every fixture must parse with the schema. Extra named fixtures (added by the breaker agent) are allowed.

## Render rules

- **One render for desktop, mobile and PDF.** Lay out with container queries on the container named `doc`
  (`@container doc (max-width: 560px)`), never viewport media queries. No second render tree.
- `edit` exists only in mode `edit` and only when the block is not locked. Use `edit.text(field)` for inline
  fields and `edit.set(patch)` for other changes. Never assume `edit` is present.
- In `read` and `print`: **an empty optional field renders nothing** (no label, no seat, no dash, no
  placeholder text). If every field is empty, render nothing.
- Long text wraps: `overflow-wrap: anywhere` on text, `min-width: 0` on grid and flex children, no
  `white-space: nowrap` on anything a person typed, no `text-overflow: ellipsis`, no fixed widths in px on text.
- `keepTogether` puts `break-inside: avoid` on a block-level wrapper, never on a flex item. A block that can be
  taller than a page must declare where it may split: `pdf.splitAt` (a CSS selector of the allowed seams, e.g. rows).
- Use the tokens (`var(--color-*)`, `var(--font-*)`); no hard-coded colours. Mark fields with
  `data-assemble="1".."7"` in reading order for the reveal.
- Hook-free, side-effect-free render; images through `<img>` with a reserved aspect ratio.

## Verify

1. `pnpm typecheck`
2. `pnpm test` (schema and fixture checks)
3. `pnpm test:blocks` (overflow at 390 and 1024 px, no placeholders in read/print, same text on every view)
4. `pnpm test:pdf` if the block sets `pdf` options or can be tall.
5. Look at it: the browser server (Playwright MCP) at 390 px wide and as a PDF of the print page.

Human-readable version: #[[file:docs/adding-a-block.md]]
