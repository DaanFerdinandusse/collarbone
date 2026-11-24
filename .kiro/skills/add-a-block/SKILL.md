---
name: add-a-block
description: Add one custom block to a Collarbone app (one file with prompt, zod schema, fixtures, PDF options and one render), register it and run the block contract tests. Use when the user asks to add, create or build a block, a card, a table or a section type for an app under apps/.
---
# Add a block

The contract is the `blocks` steering file and `docs/adding-a-block.md`. Never edit `skeleton/`.

## Steps

1. Pick the app (`apps/<app>`) and a camelCase `type` that is not yet in its `collarbone.config.ts` and is not a
   reserved name (text block types, `image`, `table`, `file`, `doc`, `document`, anything starting with `ghost`).
2. Look up any library API you are unsure of with the docs server (`resolve-library-id`, then `query-docs`):
   zod 4.6, React 19.3, Tailwind 4.3.
3. Create `apps/<app>/blocks/<kebab-name>.tsx` with a default export `defineBlock({ ... })`:
   - `type`, `title`, `agent.whenToUse`, `agent.avoidWhen` (one sentence each, in the profession's words);
   - `schema`: strict `z.object`, required fields only where the block makes no sense without them, `.min(1)` and
     `.max()` on strings, `.max()` on lists, no defaults that invent content, no `.catch()`, no field named `type`;
     the fields the person edits inline are top-level strings (`edit.text` takes no nested path);
   - `fixtures`: `typical`, `minimal` (required fields only), `extreme` (longest real names, a 90-character
     unbroken word, maximum list length, every optional field filled);
   - `pdf: { keepTogether, keepWithNext, splitAt }` as the block needs, and `skeleton: { minHeight }` (the final
     height of `typical`);
   - `Render({ data, mode, edit, doc })`: one hook-free render; a number that follows from other blocks is computed from `doc.blocks`, never stored (give the block a `fixtureDoc`); container queries on `doc`; tokens only; `edit` only when
     present; `data-field="<path>"` on the seat of every optional field; in `read`/`print` an empty optional field
     renders nothing; in `edit`, `data-edit-only` on the seat of an empty optional field and `data-edit-overlay` on a
     control laid over an image. Placeholder text never equals a label shown in read mode.
   - Shared field shapes or formatters go in a helper module in the same folder, as `.ts` unless it holds JSX. A
     helper is never registered.
4. Register it: import it in `apps/<app>/collarbone.config.ts` and add it to `blocks`. If the agent should use it in a
   particular place, add a line to `agent.instructions`.
5. Run, in order, and fix the block (never the tests) until green:
   ```
   pnpm typecheck
   pnpm test
   APP=<app> pnpm test:blocks
   APP=<app> pnpm test:pdf      # when the block sets pdf options or can be tall
   ```
   A failure names the block, the data and the element; rerun with the printed `CONTRACT_SEED` or `PDF_SEED`.
6. Look at it with the browser server at 390 px wide and save the print page as a PDF (the `block-builder` agent's
   step 6 shows how to put the block in a document on a dev server on port 3200).
7. Offer to run the `breaker` agent on the new block.

## Done when

The block file (and any new helper module) is new, `collarbone.config.ts` has one new import and one new entry,
`git status skeleton/` is clean, and all four commands pass.
