<!-- Kiro CLI 3.5.0, headless, 24 Nov 2026. One prompt (07-solar-derived-numbers.prompt.md), 9 minutes. The text below is the end of Kiro's output, unedited. -->


The blocks and instructions changed like this:
- **`cover`:** `systemKw` is gone from the schema.
- **`roofLayout`:** `panelWatts` is now required, because the kW depends on it. It is the one place the panel count and the wattage are written.
- **`equipment`:** `quantity` is optional and never written for panels. The panel row shows the roof layout's total. Only one panel line makes sense now, so I removed the second panel line from the extreme fixture.
- **`production`:** `months` is replaced by `kwhPerKw`, the yearly kWh one kW produces at the site.
- **`payback`:** `yearlySaving` is replaced by `pricePerKwh` plus an optional `selfUsePercent`. The saving and a "Based on … kWh a year at … per kWh" line are computed.
- **`financing`:** the stored `upfront` on cash and `monthly` on a loan are no longer used. `monthly` stays only for the lessor's quote on a lease.
- **`fixtureDoc`:** added to `cover`, `equipment`, `production`, `payback` and `financing`.
- **Instructions in `collarbone.config.ts`:** rewritten. The agent writes only inputs. It must not restate computed numbers (kW, panel total, kWh, saving, loan amount) in notes, paragraphs or chat. For "20 panels" it updates the roof layout, plus the cost if the price changes.
- **Mock script:** turn 2 now updates only the roof layout and payback's cost. The final chat line no longer states kW or kWh.
- **Spec files:** `.kiro/specs/solar-proposal/requirements.md` and `design.md` now describe the computed fields.

## What is now computed, and from what
| Number | Block | Computed from |
|---|---|---|
| System size (kW) | cover | roof layout panels × `panelWatts` / 1000 |
| Panel quantity | equipment | roof layout panel total |
| Monthly kWh and yearly total | production | system kW × `kwhPerKw`, spread by a fixed season curve |
| Yearly saving | payback | production's yearly total × `pricePerKwh` × `selfUsePercent` (100% if left out) |
| Cash price | financing | payback `cost` |
| Loan monthly amount | financing | payback `cost` minus the down payment, over the term, at the rate |

The months are rounded so they add up exactly to the yearly total. Panel quantity, kW and production show nothing or zero when the roof layout is missing.

## Commands
- `pnpm typecheck`: pass.
- `pnpm lint`: pass.
- `pnpm test`: pass, 281 tests.
- `APP=solar pnpm test:blocks`: pass, 91 tests.
- `APP=solar pnpm test:pdf`: pass, 11 tests.
- `pnpm test:smoke solar`: all 13 checks passed.

The block contract tests failed twice on the way, and I fixed the blocks both times:
- A computed value must not carry a `data-field` for a field that isn't stored (financing's cash price and loan monthly amount).
- Every stored optional field needs its own `data-field` element (`selfUsePercent` in payback).

## Gaps and things to know
- **Block steering and `docs/adding-a-block.md`:** neither says that computed values must not carry `data-field`, or that `data-field` only belongs on stored fields. Both rules only surfaced as test failures.
- **Spec task:** `.kiro/specs/solar-proposal/tasks.md` task 4 still reads "(the numbers agree)". I left it.
- **Two numbers are still typed:** the panel wattage inside the equipment panel's model and spec text (for example "420 W"), and payback's `cost`. The first is only covered by an instruction to match the roof layout. The cost has to be typed, because the agent supplies the price.
- **Production months:** they can no longer be edited one by one. The person edits the yield and the roof layout instead.
- **`fixtureDoc` and block order:** the contract kit puts those blocks before the block under test, but the cover really comes before the roof layout. This works because the blocks read the whole document, but the steering wording ("stand before it") is misleading.
- **kW rounding:** the cover shows one decimal, while production uses the exact kW. Either could be off by a few kWh against a hand calculation.
- **Existing documents:** any document saved with the old schemas (`systemKw`, `months`, `yearlySaving`) will fail validation and need rewriting.
