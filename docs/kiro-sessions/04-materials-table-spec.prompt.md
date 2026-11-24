Write a spec, and only a spec, for one new block in the quote app (`apps/quote`): a materials table.

A contractor lists the materials a job needs: each line has a description, an optional product code or supplier,
a quantity, a unit, a unit price and a computed line total, and the table shows its own total. Some jobs have 40
lines and product names of 90 characters. The quote's totals block must include the materials in its subtotal.

Create `.kiro/specs/quote-materials-table/` with `requirements.md`, `design.md`, `tasks.md` and `.config.kiro`, in
exactly the format of `.kiro/specs/travel-itinerary/` (EARS criteria, the same section headings, leaf tasks with
checkboxes that each name their files and requirements, the Notes section, and the Task Dependency Graph block).
Keep it small: this is one block. The tasks must be ones a later session can run one at a time: write the block
file, register it, extend the totals block, extend the mock script, run the block contract and PDF suites for this
app, and let the breaker agent attack the block.

Do not write or change any code, do not run servers or tests, do not edit anything under skeleton/, do not commit.
Finish with three lines: the files you wrote, the number of tasks, and anything you were unsure about.
