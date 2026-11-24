// The scripted demo (AGENT_MODEL=mock:solar-demo): runs the app with no API key.
// Turn 1 writes a proposal for 16 panels; turn 2 answers "Make it 20 panels instead of 16." by updating the roof
// layout, the cover, the equipment, the production, the payback and the financing so the numbers still agree.
// The script writes only inputs: the planes, the watts, the yield per kW, the price per kWh and the cost. The system
// size, the panel quantity, the months, the yearly saving, the cash price and the loan's monthly amount are computed
// by the blocks from other blocks, so turn 2 changes the roof layout (and the price) and nothing else.
import { defineMockScript, type MockContext, type MockStep, type MockTurn } from "@collarbone/skeleton/testing"

const PANEL_WATTS = 420
const KWH_PER_KW = 920
const PRICE_PER_KWH = 0.28
const PANEL_PRICE = 700
const BASE_PRICE = 3600 // inverter, battery share and labour

/** The inputs the proposal is written from, for a panel count. */
function system(panels: number) {
  const cost = BASE_PRICE + panels * PANEL_PRICE
  const west = 4
  const south = panels - west
  return {
    panels,
    cost,
    planes: [
      { label: "South roof", panels: south, columns: 4, orientation: "south", tilt: 35 },
      { label: "Garage", panels: west, columns: 2, orientation: "west", tilt: 20 },
    ],
    leaseMonthly: Math.round(cost * 0.0072),
  }
}

const cover = () => ({
  type: "cover",
  homeowner: "Maria and Jan de Vries",
  address: "Zonnelaan 14, 3512 AB Utrecht",
  date: "2027-03-16",
  installer: "Amberline Solar",
})
const roof = (s: ReturnType<typeof system>) => ({
  type: "roofLayout",
  planes: s.planes,
  panelWatts: PANEL_WATTS,
  note: "The chimney shades the top left corner of the garage roof in winter; the panels keep clear of it.",
})
const equipment = () => ({
  type: "equipment",
  items: [
    { kind: "panel", model: "Aiko Neostar 2P 420 W", warrantyYears: 25, spec: "420 W, 21.6 % efficient" },
    { kind: "inverter", model: "SolarEdge SE6000H", quantity: 1, warrantyYears: 12 },
    { kind: "battery", model: "Tesla Powerwall 3", quantity: 1, warrantyYears: 10, spec: "13.5 kWh usable" },
  ],
})
const production = () => ({
  type: "production",
  kwhPerKw: KWH_PER_KW,
  usageKwh: 6800,
  note: "Based on weather data for Utrecht.",
})
const payback = (s: ReturnType<typeof system>) => ({
  type: "payback",
  currency: "EUR",
  cost: s.cost,
  pricePerKwh: PRICE_PER_KWH,
  priceRise: 3,
  note: "Assumes the tariff stays at today's level, with a 3 % rise a year.",
})
const financing = (s: ReturnType<typeof system>) => ({
  type: "financing",
  currency: "EUR",
  options: [
    { kind: "cash", note: "You own the system from day one." },
    { kind: "loan", upfront: 0, termYears: 10, ratePercent: 4.9, note: "You own the system; the loan is paid off in 10 years." },
    { kind: "lease", upfront: 500, monthly: s.leaseMonthly, termYears: 15 },
  ],
})

const lastId = ({ outline }: MockContext): string | null => outline.at(-1)?.id ?? null
const WRITE_MS = 60
const say = (text: string): MockStep => ({ say: text, chunkMs: WRITE_MS })
const write = (...blocks: object[]): MockStep => ({
  tool: "write_blocks",
  input: (ctx: MockContext) => ({ after: lastId(ctx), blocks }),
  chunkMs: WRITE_MS,
})
const paragraph = (text: string) => ({ type: "paragraph", text })

const before = system(16)
const after = system(20)

const build: MockTurn = [
  say("I'll draft the proposal for the De Vries family, starting with the cover and the roof."),
  write(
    cover(),
    paragraph(
      "Dear Maria and Jan, thank you for inviting us to look at your roof. This proposal shows what we would install, what it would produce and what it would cost.",
    ),
    roof(before),
  ),
  say("Now the hardware and the yearly production."),
  write(equipment(), production()),
  say("And the money: payback and ways to pay."),
  write(payback(before), financing(before)),
  say("Last, a closing paragraph with the next step."),
  write(
    paragraph(
      "If this looks right, the next step is a short visit to check the roof and the meter cupboard. Call me any time. Sanne, Amberline Solar",
    ),
  ),
  say(`The draft is ready: ${before.panels} panels for € ${before.cost.toLocaleString("en-GB")}. Change anything you like.`),
]

const byType = (ctx: MockContext, type: string): string => {
  const found = ctx.outline.find((item) => item.type === type)
  if (!found) throw new Error(`The mock script expected a ${type} block`)
  return found.id
}
const update = (type: string, build: (s: ReturnType<typeof system>) => { type: string }): MockStep => ({
  tool: "update_block",
  input: (ctx: MockContext) => {
    return { id: byType(ctx, type), data: build(after) }
  },
  chunkMs: WRITE_MS,
})

const twentyPanels: MockTurn = [
  say("20 panels instead of 16 changes the roof layout and the price; the other blocks follow from them. Reading the document first."),
  { tool: "read_document", input: {}, chunkMs: WRITE_MS },
  update("roofLayout", roof),
  say("The roof layout is updated. Now the price."),
  update("payback", payback),
  say(`Done: the roof layout now has ${after.panels} panels and the price is € ${after.cost.toLocaleString("en-GB")}.`),
]

export default defineMockScript("solar-demo", [build, twentyPanels], {
  byMessage: { "Make it 20 panels instead of 16.": twentyPanels },
})
