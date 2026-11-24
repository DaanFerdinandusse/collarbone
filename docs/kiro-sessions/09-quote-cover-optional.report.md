<!-- Kiro CLI 3.5.0, headless, 24 Nov 2026. The text below is the end of the agent's output, unedited. -->

The quote cover now needs only the project title and the client, so a missing quote number no longer drops it. `pnpm typecheck`, `pnpm lint`, `pnpm test` (284), `APP=quote pnpm test:blocks` (91), `APP=quote pnpm test:pdf` (11) and `pnpm test:smoke quote` all pass. I changed no tests and nothing under `skeleton/`.

**What I changed in `apps/quote`**
- **`blocks/cover.tsx`, schema:** `siteAddress`, `quoteNumber`, `issueDate` and `validUntil` are now optional.
  - The "valid until is not before the issue date" check now applies only when both dates are given.
  - I reworded the cover's `whenToUse` and the field descriptions to match.
- **`blocks/cover.tsx`, render:** a missing field's label and value are left out in read and print, so there is no empty label, dash or placeholder. In the editor the field's seat is still there, hidden until the person works in that block, so they can fill it in. I did not add a new test for the optional cover rendering.
- **`blocks/cover.tsx`, fixtures:** `minimal` now has only a title and a client, so the contract and PDF tests render a bare cover. The old `minimal` fixture had every field filled, and `typical` and `extreme` still cover that case.
- **`collarbone.config.ts`:** the instructions now say to write the cover as soon as the title and client are known. They name the address, number and dates as the fields to leave out, and say never to drop the cover for them.

**What I found on the second read of the instructions**
- **Terms (fixed):** the instructions say "terms (exactly one, last)", but the schema requires `paymentTerms`, and nothing said what to do when the contractor gave none. The agent would hit the same kind of rejection, or invent terms. I added a line to the instructions to write everything else, leave terms out until payment terms are given, and name that in the closing line. I kept `paymentTerms` required, because an empty terms block would be meaningless.
- **Totals description (fixed):** the totals block's `whenToUse` in `blocks/totals.tsx` said the subtotal comes from "every lineItems block". The code and the instructions also include `materialsTable`, so I corrected the text.
- **Consistent, no change:** the other optional fields the instructions mention already match their schemas. Those are the deposit, the notes, the schedule start date, and a material's code and supplier.
- **Schedule, not changed:** the schema requires `weeks` and at least one phase. The instructions never say what to do when the job length is unknown. The agent will probably leave the schedule out, but it isn't told to. I left this alone because I'd be guessing the intended behaviour.
