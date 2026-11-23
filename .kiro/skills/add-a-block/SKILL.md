---
name: add-a-block
description: Add one custom block to a Collarbone app (one file with prompt, zod schema, fixtures, PDF options and one render), register it and run the block contract tests. Use when the user asks to add, create or build a block, a card, a table or a section type for an app under apps/.
---
# Add a block

The contract is the `blocks` steering file and `docs/adding-a-block.md`. Never edit `skeleton/`.

## Steps

1. Pick the app (`apps/<app>`) and a camelCase `type` that is not yet in its `collarbone.config.ts`.
2. Look up any library API you are unsure of with the docs server (`resolve-library-id`, then `query-docs`):
   zod 4.6, React 19.3, BlockNote 0.57.
3. Create `apps/<app>/blocks/<kebab-name>.tsx` with a default export `defineBlock({ ... })`:
   - `type`, `title`, `agent.whenToUse`, `agent.avoidWhen` (one sentence each, in the profession's words);
   - `schema`: strict `z.object`, required fields only where the block makes no sense without them, `.max()` on
     lists, no defaults that invent content;
   - `fixtures`: `typical`, `minimal` (required fields only), `extreme` (longest real names, a 90-character
     unbroken word, maximum list length, every optional field filled);
   - `pdf: { keepTogether, keepWithNext }` and `skeleton: { minHeight }` (the final height of `typical`);
   - `Render({ data, mode, edit })`: one render; container queries on `doc`; tokens only; `edit` only when
     present; in `read`/`print` empty optional fields render nothing.
4. Register it: import it in `apps/<app>/collarbone.config.ts` and add it to `blocks`.
5. Run, in order, and fix the block (never the tests) until green:
   ```
   pnpm typecheck
   pnpm test
   pnpm test:blocks
   pnpm test:pdf      # when the block sets pdf options or can be tall
   ```
6. Look at it with the browser server at 390 px wide and save the print page as a PDF.
7. Offer to run the `breaker` agent on the new block.

## Done when

The file is the only new file, `collarbone.config.ts` has one new import and one new entry, `git status skeleton/`
is clean, and all four commands pass.
