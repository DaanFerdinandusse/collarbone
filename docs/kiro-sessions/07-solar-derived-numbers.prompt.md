With a real model, the solar proposal's numbers disagreed after I asked for 20 panels instead of 16.

The roof layout, the cover (8.4 kW) and the equipment (20 panels) were right. But the production chart's twelve months
add up to 7,750 kWh, while the agent's note under the chart says 8,400 kWh, and the payback block's yearly saving
(2,352) was worked out from 8,400. A proposal must never show numbers that contradict each other.

A block can read the whole document (`doc` in `Render`; see "Numbers that follow from other blocks are computed, never
stored" in the blocks steering). Make every number that follows from another block computed instead of typed by the
agent:
- the system size on the cover, from the roof layout (panels times watts);
- the panel quantity in the equipment block, from the roof layout;
- the yearly saving in the payback block, from the production block's yearly total times the price per kWh;
- anything else in the app that can be derived the same way.
Take the derived fields out of the schemas, the agent's instructions and the mock script, give each block that reads
others a `fixtureDoc`, and tell the agent not to restate computed numbers in notes or prose.

Do not edit anything under skeleton/. Do not commit. You are done when `pnpm typecheck`, `pnpm lint`, `pnpm test`,
`APP=solar pnpm test:blocks`, `APP=solar pnpm test:pdf` and `pnpm test:smoke solar` pass. Finish with what you changed,
which numbers are now computed and from what, each command with its result, and anything in the template or its
instructions that was wrong or missing.
