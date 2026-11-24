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
  Render({ data, mode, edit, doc }) {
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

Other files in `blocks/` are helpers (field shapes, formatters, shared render parts): they register nothing. Write
them as `.ts` unless they hold JSX; the travel app has `fields.ts`, `photos.ts` and `meta.tsx`.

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
  `edit.text(field)` for inline text and `edit.set(patch)` for the rest. `edit.text` takes a top-level string field
  only; a nested string (a row's label) needs an input of your own and `edit.set` of the whole list, so keep the
  fields people edit at the top level. `edit.set` merges shallowly; `edit.set({ field: undefined })` clears a field.
  `Render` calls no React hooks, so edit inputs are uncontrolled (`defaultValue`).
- **Read and print.** An empty optional field renders nothing: no label, no dash, no placeholder. An empty block
  renders nothing.
- **Wrapping.** Long text wraps (`overflow-wrap: anywhere`, `min-width: 0` on grid and flex children). No
  ellipsis, no `nowrap` on typed text.
- **Look.** Tokens only (`var(--color-*)`, `var(--font-*)`); never the agent-work colours. With Tailwind the tokens
  are arbitrary values (`text-(--color-foreground)`, `font-(family-name:--font-display)`) and the container query is
  `@max-[560px]/doc:`. `document.css` and `print.css` style `.cb-doc img` outside any CSS layer, so image utilities
  for height, max-height or object-fit need `!` (`!size-full !max-h-none !object-cover`). Fields carry
  `data-assemble="1".."7"` in reading order for the reveal.
- **Print.** A header that must stay whole and stay with what follows sets both `keepTogether` and `keepWithNext`;
  `keepWithNext` alone does not keep it whole.

## 4. Verify

```
pnpm typecheck
pnpm test                    # unit and property tests
APP=<app> pnpm test:blocks   # storage, overflow at 390 and 1024 px and print width, no placeholders, same text everywhere (Chrome)
APP=<app> pnpm test:pdf      # when the block sets pdf options or can be tall (Chrome)
```

There is no test file per block: the block contract tests run over every registered block and every fixture.

## 5. In Kiro

- Ask Kiro to add the block, or use the `block-builder` agent. The `blocks` steering file loads as soon as a block
  file is opened.
- When Kiro creates a `.tsx` file in `blocks/`, a hook asks it to register the block, check the fixtures and run the
  block tests; for a helper module (no `defineBlock` default export) it does nothing.
  When Kiro saves a block file, a hook runs the fast tests; when it finishes a turn, the stop gate keeps it working
  until typecheck and tests are green (it gives up after three failing attempts and reports).
- Then run the `breaker` agent on the block: it adds the worst content it can invent as extra fixtures and reports
  what broke.
- If the block seems to need a change in `skeleton/`, the skeleton is missing an extension point. Kiro is blocked
  from editing `skeleton/` unless you start it with `COLLARBONE_EDIT_SKELETON=1`; name the gap instead.

## 6. Mark your fields: what the contract tests check

`pnpm test:blocks` renders every registered block, every fixture and generated variants of them through the real
read-only renderer in Chromium. It can only tell an empty seat from real content if you mark your fields.

**The mark.** Put `data-field="<path>"` on the outermost element that exists only because of that field: its
seat, with its label, separator and value. The path is a key of the schema (`"note"`) or a dot path into a list
(`"rows.0.note"`, `"stats.2.label"`). Render the element only when the field has content.

```tsx
{data.note ? (
  <p className="stay-note" data-field="note">
    <span className="label">Note</span> {data.note}
  </p>
) : null}
```

**Empty.** A value is empty when it is missing, `null`, a string of only whitespace, a boolean (a flag is not
content), or a list or object holding only empty values. A number, `0` included, is content.

**Empty field shell.** A visible `[data-field]` element is a shell when its field is empty, or when it shows no
text and no media (`img` with a `src`, `svg`, `video`, `canvas`, `picture`, `iframe`, `object`).

In `read` and `print` mode the tests require, for the fixtures and for data with optional fields removed, strings
emptied and lists cleared wherever your schema allows it:

- no empty field shell, and no `data-field` that names something other than a schema field;
- no `input`, `textarea`, `select`, `[contenteditable]` or `[placeholder]`;
- no placeholder text: no text you pass as `edit.text(field, { placeholder })`, and no `undefined`, `null`,
  `NaN`, `[object Object]` or `Invalid Date`, unless that same text is in the data or your block shows it in
  edit mode anyway (a label);
- every optional top-level field whose removal changes what the reader sees is marked with `data-field`;
- a block whose fields are all empty shows nothing.

The other checks, for the same data and for every string replaced by a 90-character word without spaces or by a
very long sentence, and lists grown to their maximum (at most 30 items):

- **Overflow**: at container widths 390 px and 1024 px (read) and at the printable width of the paper (print),
  no element and no text of the block reaches past the `doc` container, and no element clips text
  (`overflow: hidden` or `clip`, and in print also `auto` or `scroll`). Images are served 1600 x 1000 px, so a
  missing `max-width` shows up.
- **Same text**: desktop (1024 px), mobile (390 px) and print show the same words in the same order. Hide
  nothing on narrow containers; rearrange it.
- **Storage**: every fixture and every generated variant parses, survives a JSON round trip and parses to itself.

`pnpm test:pdf` prints random documents of up to 40 blocks (text of random length and your fixtures) and reads the
PDFs back: a `keepTogether` block that fits on a page is never split, a `keepWithNext` block stays with the next
one, no page is blank, nothing is painted outside the page and all text is in the PDF. For print:

- A `keepTogether` block is kept whole by its wrapper; inside it, use any layout. A block that can be taller than
  a page sets `splitAt` to the elements it may break between (`"tr"`, `".room"`), and those seams must be in
  block flow or table rows, never flex or grid items (Chromium ignores `break-inside` there).
- Chromium repeats `<thead>` and `<tfoot>` on every printed page: put a total row in `<tbody>`.

**When a test fails** it names the block, the data and the element, for example:

```
stay, fixture "extreme", name: 90-char word:
  at 390px: <h3.stay-name data-field=name> "WMQGOHD..." text spans 0..1205px of 390px
  replay: CONTRACT_SEED=1835072210
```

Run one app with `APP=travel pnpm test:blocks` (or `pnpm test:pdf`). Replay a failure with the printed
`CONTRACT_SEED` (or `PDF_SEED`); `CONTRACT_RUNS` and `PDF_RUNS` change the number of generated cases. A failing
PDF is saved under `test-results/pdf/`.

## 7. Quiet editing: controls where the person works

In the editor a block renders in mode `edit`, but it should still read like the document. Two attributes let the
editor hide your edit controls until the person works in the block (`skeleton/src/editor/editor.css`):

- `data-edit-only` on the seat of an **empty optional field** in edit mode (its label, its input). The editor shows
  it only while a field of the block has focus or the block is selected, so an unfilled card does not show a row
  of placeholders. Never put it on a field that has a value.
- `data-edit-overlay` on a control laid **over** content, such as a photo picker on an image. It shows on hover and
  focus; it takes no space, so nothing moves.

```tsx
{data.note || edit ? (
  <p data-field="note" {...(data.note ? {} : { "data-edit-only": "" })}>
    {edit ? edit.text("note", { placeholder: "Note" }) : data.note}
  </p>
) : null}
```

The skeleton provides only the two attributes. The travel app's `blocks/meta.tsx` wraps them as `editOnly(value)` and
`overlay`, and has `MetaLine`/`facts` (a fact line with a `data-field` seat per fact) and the controls below; it is
app code, so copy what you need into your own app's helper.

Keep edit controls in the document's own type: a date reads as the formatted date with the native picker laid
over it, a choice reads as its label with the select laid over it (`DateField` and `ChoiceField` in the travel
app's `blocks/meta.tsx`). A text input cannot wrap; use a `textarea` with `field-sizing: content` for a
field that can be long.
