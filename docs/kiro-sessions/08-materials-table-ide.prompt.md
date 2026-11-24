<!-- Kiro IDE (desktop app), 24 Nov 2026. There was no typed prompt: the build was started from the spec. -->

The spec `.kiro/specs/quote-materials-table` (requirements, design and tasks, written by Kiro in session 04) was
opened in the Kiro IDE and its tasks were started with the **Start task** button above each task in `tasks.md`,
in the order of the spec's dependency graph:

1. **Start task** on 1.1 (the block)
2. **Start task** on 2.2 (the `subtotalOf` helper and its tests)
3. **Start task** on 2 (the two tasks left in the group: 2.1 and 2.3)
4. **Start task** on 3.1 (the mock script)
5. **Start task** on 4 (4.1 the verification suites, then 4.2 the breaker fixtures)

Each click opened its own session in Kiro's chat panel ("Execute Task: …"). Kiro asked before every terminal
command; each command was read and allowed (`pnpm typecheck`, `pnpm lint`, `pnpm test`, `APP=quote pnpm test:blocks`,
`APP=quote pnpm test:pdf`, `git status --short skeleton/`, a `node -e` one-liner that printed a string's length, and a
temporary vitest file that Kiro wrote, ran and deleted). The folder was trusted in Kiro when its first command needed
a terminal.

Nothing was typed into Kiro's chat and no file was edited by hand during the build. The whole build was filmed from
the Kiro window; the footage is in the submission video.
