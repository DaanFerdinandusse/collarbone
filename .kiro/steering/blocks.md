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
  type: 'stay',                                  // camelCase letters and digits, unique in the app
  title: 'Stay',                                 // shown in the insert menu and the agent's block catalog
  agent: {
    whenToUse: 'One hotel or lodging for one or more nights.',
    avoidWhen: 'A restaurant or an activity.',   // optional, but write it
  },
  schema: z.object({ name: z.string().min(1).max(120), nights: z.number().int().min(1).max(90), note: z.string().min(1).max(300).optional() }),
  fixtures: { typical: {...}, minimal: {...}, extreme: {...} },
  pdf: { keepTogether: true },                   // keepWithNext, splitAt: see "Print" below
  skeleton: { minHeight: 180 },                  // footprint reserved while it streams (default 96)
  Render({ data, mode, edit, doc }) { ... },     // mode: 'edit' | 'read' | 'print'; doc: the whole document
})
```

**Numbers that follow from other blocks are computed, never stored.** `doc.blocks` is the whole document in order
(`{ id, type, data }` each, this block included). A totals block reads the line-item blocks and adds them up in
its render; a summary block counts the days. Do not put such a number in the schema: the agent gets sums wrong
and a stored sum goes stale when the person edits a row. A block only ever changes its own data. Guard for a
document without the blocks you read (show nothing or a zero), and give the definition a
`fixtureDoc: [{ type, data }, ...]` so the contract tests render your fixtures with those blocks before it.

Then import it in `apps/<app>/collarbone.config.ts` and add it to `blocks: [...]`. Nothing else: the engine derives
the BlockNote spec, the agent's tool schema, the agent's block catalog, the insert menu, the read and print renders
and the block contract tests from the registered list. There is no test file per block.

The registry checks every definition when the config is imported (by the app, by `pnpm test:blocks`) and throws a
`RegistryError` naming the block for: a type that is not camelCase, is already registered, is reserved (the text
block types, BlockNote names such as `image`, `table`, `file`, `text`, `link`, and `block`, `doc`, `document`) or
starts with `ghost`; a missing `title`, `agent.whenToUse` or `Render`; a schema that is not a `z.object`, has a field
named `type` or uses `.catch()`; a missing `typical`, `minimal` or `extreme` fixture; a fixture that does not parse or
does not survive a JSON round trip.

## Helper modules in `blocks/`

Every file in `apps/<app>/blocks/` that is not a block is a helper (shared field shapes, formatters, render parts). A
helper registers nothing and is never added to `blocks: [...]`. Write a helper as `.ts` unless it contains JSX. A
`.tsx` helper (the travel app's `meta.tsx`) is allowed, but the `block-created` hook fires on every new `.tsx` file
in `blocks/`: when a new `.tsx` file does not default-export `defineBlock(...)`, it is a helper and needs no
registration. Test files there end in `.test.ts`.

## Schema rules

- A `z.object` with the fields the person would recognise. Never `z.any()`, `z.unknown()`, `.passthrough()` or
  `.catch()`, and no field named `type` (the agent writes `{ type, ...data }`).
- Required fields are the ones without which the block makes no sense; everything else `.optional()`.
- Every string has `.min(1)` and a `.max(n)`; every list has a `.max(n)`. No defaults that invent content
  (`.default('Untitled')` is forbidden: nothing default-filled is ever stored).
- Plain stored values: dates as ISO strings (`z.iso.date()`), times as `HH:MM`, money as
  `{ amount: number, currency: 'EUR' }`; format them only in the render. `.describe('...')` on a field reaches the
  agent through the tool's JSON Schema.
- **Keep the fields the person edits as inline text at the top level.** `edit.text(field)` takes a top-level string
  field only. A nested string (a list item's label, a row's amount) needs an input of your own and `edit.set` of the
  whole list. Flatten where you can: the travel `transport` block has `from` and `to` as strings, not
  `{ place }` objects.

## Fixtures

- `typical`: what a real document holds. `minimal`: only the required fields.
- `extreme`: **the worst realistic content**: the longest names you have seen, a 90-character unbroken word, the
  maximum list length, **every optional field filled**. The contract tests generate variants only from fields some
  fixture fills, so a field no fixture fills is never tested.
- Every fixture must parse with the schema. Extra named fixtures (added by the breaker agent) are allowed.

## Render rules

- **One render for desktop, mobile and PDF.** Lay out with container queries on the container named `doc`, never
  viewport media queries: in plain CSS `@container doc (max-width: 560px) { ... }`, in Tailwind
  `@max-[560px]/doc:...`. No second render tree; hide nothing on narrow containers, rearrange it.
- Hook-free and side-effect-free: `Render` must not call React hooks. Inputs in edit mode are uncontrolled
  (`defaultValue` plus `onChange`).
- Long text wraps: `overflow-wrap: anywhere` (Tailwind `wrap-anywhere`) on text, `min-width: 0` on grid and flex
  children, no `white-space: nowrap` on anything a person typed, no `text-overflow: ellipsis`, no fixed px widths on
  text, and no `overflow: hidden` or `clip` on an element that holds text.
- Styling: tokens only, no hard-coded colours. With Tailwind, tokens are arbitrary values:
  `text-(--color-foreground)`, `bg-(--color-card)`, `border-(--color-border)`, `font-(family-name:--font-display)`.
  The app's `app/globals.css` has `@source "../blocks"`, so utilities in block files are compiled. Plain CSS files
  under `blocks/` are also read by the contract tests, but the app layout does not import them for you.
- Images: `<img>` inside a box with a reserved aspect ratio. The skeleton's `document.css` and `print.css` set
  `height: auto`, `max-height` and `object-fit` on `.cb-doc img` outside any CSS layer, so Tailwind utilities for
  those properties need the `!` modifier (`!size-full !max-h-none !object-cover`). The contract tests serve every
  image as a 1600 x 1000 picture, so an image without a size limit shows up as overflow.
- Mark fields with `data-assemble="1"`..`"7"` in reading order for the reveal.

## Mark your fields (`data-field`) and what counts as a placeholder leak

`pnpm test:blocks` can only tell an empty seat from real content if you mark your fields.

- Put `data-field="<path>"` on the **outermost element that exists only because of that field**: its seat, with its
  label, separator and value. The path is a schema key (`"note"`) or a dot path into a list (`"rows.0.note"`).
- In `read` and `print`, **render the seat only when the field has content**. Empty means: missing, `null`, only
  whitespace, a boolean, or a list or object holding only empty values. A number, `0` included, is content.
- **Every optional top-level field whose removal changes the visible text must be marked.** A `data-field` that
  names something other than a schema field fails.
- A visible `[data-field]` element is an **empty field shell** (a failure) when its field is empty, or when it shows
  no text and no media (`img` with a `src`, `svg`, `video`, `canvas`, `picture`, `iframe`, `object`).
- A **placeholder leak** (a failure) in `read` or `print` is any of: an `input`, `textarea`, `select`,
  `[contenteditable]` or `[placeholder]` element; text you pass as `edit.text(field, { placeholder })`; the strings
  `undefined`, `null`, `NaN`, `[object Object]` or `Invalid Date`. A text counts as a leak unless it is in the data or
  your block also shows it in edit mode (a fixed label). So never reuse a default label as a placeholder: the travel
  `note` shows "Advisor's tip" as its label in every mode, and its placeholder is different text.
- A block whose fields are all empty renders nothing.

```tsx
{data.note ? (
  <p data-field="note">
    <span className="label">Note</span> {data.note}
  </p>
) : null}
```

## Editing (`edit`) and quiet editing

- `edit` exists only in mode `edit` and only when the agent is not writing this block. Never assume it is present.
- `edit.text(field, { placeholder?, multiline? })` returns an inline editable span for a **top-level string field**;
  emptying an optional field sets it to `undefined`.
- `edit.set(patch)` merges the patch shallowly into the block's current data; `edit.set({ field: undefined })` clears
  an optional field. The result must still satisfy the schema, or the save is rejected.
- **Quiet editing** (skeleton, `skeleton/src/editor/editor.css`): put the attribute `data-edit-only` on the seat of an
  **empty optional field** in edit mode; the editor shows it only while a field of the block has focus or the block
  is selected. Put `data-edit-overlay` on a control laid **over** content (a photo picker on an image); it shows on
  hover and focus and takes no space. Never put `data-edit-only` on a field that has a value.
- The skeleton provides only those two attributes. The helpers `editOnly(value)`, `overlay`, `MetaLine`, `facts`,
  `DateField` and `ChoiceField` live in the **travel app** (`apps/travel/blocks/meta.tsx`), not in the skeleton: copy
  what you need into your app's own helper, or write the attributes by hand:

```tsx
{data.note || edit ? (
  <p data-field="note" {...(data.note ? {} : { 'data-edit-only': '' })}>
    {edit ? edit.text('note', { placeholder: 'Note' }) : data.note}
  </p>
) : null}
```

- Keep edit controls in the document's own type: a date reads as the formatted date with the native picker laid over
  it, a choice reads as its label with the select laid over it. A text input cannot wrap; use a `textarea` with
  `field-sizing: content` for a field that can be long.

## Print

- `pdf.keepTogether` puts `break-inside: avoid` on the block's wrapper (never a flex item); inside it, use any layout.
- `pdf.keepWithNext` puts `break-after: avoid` on it. A header that must also stay whole sets **both**
  `keepTogether` and `keepWithNext` (the travel `dayHeader`). A run of keep-with-next blocks and the keep-together
  block after it are wrapped in one keep group.
- A block that can be taller than a page sets `pdf.splitAt` to a CSS selector of the elements it may break between
  (`'[data-row]'`, `'tr'`); those seams must be in block flow or table rows, never flex or grid items (Chromium ignores
  `break-inside` there).
- Chromium repeats `<thead>` and `<tfoot>` on every printed page: put a total row in `<tbody>`.

## Verify

1. `pnpm typecheck`
2. `pnpm test` (unit and property tests; includes any `*.test.ts` in the app)
3. `APP=<app> pnpm test:blocks`: storage, overflow at 390 and 1024 px and print width, no placeholders or empty
   fields in read and print, same text on every view. A failure names the block, the data and the element and prints
   `CONTRACT_SEED=<n>` to replay it.
4. `APP=<app> pnpm test:pdf` when the block sets `pdf` options or can be tall (`PDF_SEED=<n>` replays; the failing PDF
   is saved to `test-results/pdf/`).
5. Look at it: the browser server (Playwright MCP) at 390 px wide and as a PDF of the print page `/d/<docId>/print`.

Human-readable version: #[[file:docs/adding-a-block.md]]

## What tripped earlier builds

- **A placeholder equal to a default label.** A heading that defaults to "Roof layout" with the edit placeholder
  "Roof layout" is a placeholder leak: the contract test sees the placeholder text on the read page. Use a
  placeholder that says what to type ("Name this roof plane").
- **`keepWithNext` on a tall block.** A cover or another tall block with `keepWithNext` can be impossible to place
  when two of them follow each other; the PDF suite generates such documents. Use `keepTogether` alone for tall
  blocks and `keepWithNext` for headers.
- **A fixture that breaks its own schema** (a list longer than its `.max()`) is not a type error. It fails when the
  config is imported, as a `RegistryError`, which you see when `pnpm test:blocks` starts.
- **`data-field` belongs to stored fields only.** A value computed in the render (a total, a monthly payment) must not
  carry `data-field`; every stored optional field that is shown needs its own `data-field` element.
- **A total row at the foot of a table** needs `break-before: avoid` (or to sit in one unsplittable group with the
  last row), or it lands alone on the next page when the table splits.
