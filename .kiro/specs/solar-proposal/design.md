# Design: solar-proposal

## Shape

`apps/solar`: the generated scaffold, `collarbone.config.ts`, `theme.css`, `app/layout.tsx` (fonts), `mock/solar-demo.ts`, six block files and two helpers
(`blocks/fields.ts`: schemas, formatters, the payback and roof arithmetic; `blocks/parts.tsx`: edit-mode inputs). Nothing under `skeleton/` changes.

## Derived, not stored

Everything that follows from another block is computed in `Render` through `apps/solar/blocks/derive.ts` and never stored: the system size (cover) and the panel quantity (equipment) from the roof layout; the months and yearly total (production) from the system size and `kwhPerKw`; the yearly saving (payback) from that total and `pricePerKwh`; the cash price and a loan's monthly amount (financing) from the payback cost. Each of these blocks has a `fixtureDoc`. Rows per plane, the payback year and the 25-year gain are computed from the block's own fields.
Figures that appear in more than one block (panel count, kW, cost) are stored in each block and kept equal by the agent's instructions and the mock script.

## Drawing

Roof plan: one SVG per plane (roof rectangle, panel grid sized to fit, compass arrow, tilt profile); text sits in HTML beside it.
Production: CSS bars in a 12-column grid, a fixed chart height, values written vertically so nothing is cut at 390 px.
Payback: one SVG path, a zero line and a marker circle. No chart library.

## Correctness properties

The blocks are covered by `block-contract` and `pdf-pagination`. This spec adds no properties of its own.
