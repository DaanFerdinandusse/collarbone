// The scripted demo (AGENT_MODEL=mock:solar-demo): runs the app with no API key.
// Turn 1 writes a proposal for 16 panels; turn 2 answers "Make it 20 panels instead of 16." by updating the roof
// layout, the cover, the equipment, the production, the payback and the financing so the numbers still agree.
// Every figure comes from one function of the panel count, the way the agent's instructions ask.
import { defineMockScript, type MockContext, type MockStep, type MockTurn } from "@collarbone/skeleton/testing"

const PANEL_WATTS = 420
const KWH_PER_KW = 920
const PRICE_PER_KWH = 0.28
const SHARE = [2.5, 4.5, 8, 11, 13.5, 14, 14.5, 12.5, 9.5, 5.5, 2.8, 1.7] // percent of the year, Jan to Dec
const PANEL_PRICE = 700
const BASE_PRICE = 3600 // inverter, battery share and labour

/** Everything the proposal shows, worked out once from the panel count. */
function system(panels: number) {
  const kw = Math.round(((panels * PANEL_WATTS) / 1000) * 10) / 10
  const yearly = Math.round(kw * KWH_PER_KW)
  const cost = BASE_PRICE + panels * PANEL_PRICE
  const west = 4
  const south = panels - west
  const rate = 4.9 / 100 / 12
  const months = 120
  const loanMonthly = Math.round((cost * rate) / (1 - (1 + rate) ** -months))
  return {
    panels,
    kw,
    cost,
    saving: Math.round(yearly * PRICE_PER_KWH),
    months: SHARE.map((share) => Math.round((yearly * share) / 100)),
    planes: [
      { label: "South roof", panels: south, columns: 4, orientation: "south", tilt: 35 },
      { label: "Garage", panels: west, columns: 2, orientation: "west", tilt: 20 },
    ],
    loanMonthly,
    leaseMonthly: Math.round(cost * 0.0072),
  }
}

const cover = (s: ReturnType<typeof system>) => ({
  type: "cover",
  homeowner: "Maria and Jan de Vries",
  address: "Zonnelaan 14, 3512 AB Utrecht",
  date: "2027-03-16",
  systemKw: s.kw,
  installer: "Amberline Solar",
})
const roof = (s: ReturnType<typeof system>) => ({
  type: "roofLayout",
  planes: s.planes,
  panelWatts: PANEL_WATTS,
  note: "The chimney shades the top left corner of the garage roof in winter; the panels keep clear of it.",
})
const equipment = (s: ReturnType<typeof system>) => ({
  type: "equipment",
  items: [
    { kind: "panel", model: "Aiko Neostar 2P 420 W", quantity: s.panels, warrantyYears: 25, spec: "420 W, 21.6 % efficient" },
    { kind: "inverter", model: "SolarEdge SE6000H", quantity: 1, warrantyYears: 12 },
    { kind: "battery", model: "Tesla Powerwall 3", quantity: 1, warrantyYears: 10, spec: "13.5 kWh usable" },
  ],
})
const production = (s: ReturnType<typeof system>) => ({
  type: "production",
  months: s.months,
  usageKwh: 6800,
  note: "Based on weather data for Utrecht.",
})
const payback = (s: ReturnType<typeof system>) => ({
  type: "payback",
  currency: "EUR",
  cost: s.cost,
  yearlySaving: s.saving,
  priceRise: 3,
  note: "Assumes € 0.28 per kWh.",
})
const financing = (s: ReturnType<typeof system>) => ({
  type: "financing",
  currency: "EUR",
  options: [
    { kind: "cash", upfront: s.cost, note: "You own the system from day one." },
    { kind: "loan", upfront: 0, monthly: s.loanMonthly, termYears: 10, ratePercent: 4.9, note: "You own the system; the loan is paid off in 10 years." },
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
    cover(before),
    paragraph(
      "Dear Maria and Jan, thank you for inviting us to look at your roof. This proposal shows what we would install, what it would produce and what it would cost.",
    ),
    roof(before),
  ),
  say("Now the hardware and the yearly production."),
  write(equipment(before), production(before)),
  say("And the money: payback and ways to pay."),
  write(payback(before), financing(before)),
  say("Last, a closing paragraph with the next step."),
  write(
    paragraph(
      "If this looks right, the next step is a short visit to check the roof and the meter cupboard. Call me any time. Sanne, Amberline Solar",
    ),
  ),
  say(`The draft is ready: ${before.panels} panels, ${before.kw} kW, € ${before.cost.toLocaleString("en-GB")}. Change anything you like.`),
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
  say("20 panels instead of 16 changes the roof, the equipment, the production, the payback and the financing. Reading the document first."),
  { tool: "read_document", input: {}, chunkMs: WRITE_MS },
  update("roofLayout", roof),
  update("cover", cover),
  update("equipment", equipment),
  say("Roof, cover and equipment are updated. Now the production and the money."),
  update("production", production),
  update("payback", payback),
  update("financing", financing),
  say(
    `Done: ${after.panels} panels, ${after.kw} kW, about ${Math.round(after.months.reduce((a, b) => a + b, 0)).toLocaleString("en-GB")} kWh a year, € ${after.cost.toLocaleString("en-GB")}.`,
  ),
]

export default defineMockScript("solar-demo", [build, twentyPanels], {
  byMessage: { "Make it 20 panels instead of 16.": twentyPanels },
})
