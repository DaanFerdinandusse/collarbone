---
inclusion: always
---
# Testing rules

The tests are the template's memory of every failure. Treat them as part of the product.

## Property tests are required

- In `tasks.md`, **never postfix a property-test task with `*`**. Property-test tasks are required tasks,
  in every spec, including specs you generate or regenerate.
- Every correctness property in a spec's `design.md` is implemented as exactly ONE property test.
- Library: fast-check 4.11.0 with vitest (`@fast-check/vitest` or `fc.assert`). Do not write a PBT library.
- **`numRuns` >= 100** for every property (`{ numRuns: 100 }` or more). Model-based tests use `fc.commands`
  with `fc.asyncModelRun` or `fc.scheduledModelRun` for interleavings.
- The first line of each property test is the tag comment, with the spec folder name, number and title
  copied exactly from `design.md` (and from contract section 12):

  ```ts
  // Feature: document-ops, Property 5: A repeated submission changes nothing
  ```
- Property test files end in `.property.test.ts` (never `.tsx`; Kiro links only `.ts` files to properties).

## Never weaken a test

- Never lower `numRuns`, narrow an arbitrary, add a `.skip`/`.only`, loosen an assertion or delete a fixture to
  make a test pass. Fix the code.
- If you believe a property itself is wrong, stop and say so, with the shrunk counterexample. Do not edit it.
- When fast-check reports a counterexample, paste the shrunk value and the seed in your reply, add it as a
  unit test or a fixture, then fix the code.

## Which command for which change

| You changed | Run |
|---|---|
| anything | `pnpm typecheck` |
| `skeleton/src/doc`, `client`, `editor`, `agent`, `db` | `pnpm test` |
| a block file, `skeleton/src/blocks`, `skeleton/src/ui`, theme | `pnpm test` then `pnpm test:blocks` |
| `skeleton/src/print`, a block's `pdf` options | `pnpm test:pdf` |
| routes, chat, streaming, the whole flow | `pnpm test:e2e` |

Automated tests never call a real model: they use `AGENT_MODEL=mock:<script>`.

## Hooks that hold you to this

- When you create a block file, a hook asks you to register it and check its fixtures.
- When you save a block or core file, a hook runs `pnpm test` and stores the result.
- When you finish a turn, the stop gate runs `pnpm typecheck` and `pnpm test`. If they fail you keep
  working. After three failed attempts in a row the gate gives up (the CLI pushes back at most once per
  turn): then report exactly what still fails.
