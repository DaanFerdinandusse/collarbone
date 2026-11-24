In real use of the quote app (`apps/quote`) the agent left the cover out of a quote.

The contractor's message gave the client, the site address, the job, the prices and a start date, but no quote
number. The agent wrote every other block, its tool row said "Left out Bathroom refit", and it ended with: "The
draft is in the document. The cover couldn't be added because a quote number is required; please provide one."

The cause: the `cover` block's schema requires fields that the agent instructions in
`apps/quote/collarbone.config.ts` tell the agent to leave out when they are not known (quote number, site address,
dates). The instructions and the schema must say the same thing.

Fix it in `apps/quote` only:

1. A quote gets its cover whenever the project title and the client are known. Make every cover field that the
   instructions call optional really optional in the schema.
2. A missing field shows nothing when the quote is read or printed: no empty label, no dash, no placeholder. In the
   editor the person can still fill it in.
3. The fixtures cover a cover with only the required fields, so the contract and PDF tests see it.
4. Read the instructions once more and make sure nothing else in them asks for something a schema forbids, or the
   other way round. Report anything you find, fix what is in `apps/quote`.

Do not change anything under `skeleton/`. Then run `pnpm typecheck`, `pnpm lint`, `pnpm test`,
`APP=quote pnpm test:blocks`, `APP=quote pnpm test:pdf` and `pnpm test:smoke quote`, fix the code (never the tests)
until they pass, and report what you changed and what you found.
