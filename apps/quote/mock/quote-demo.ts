// The scripted demo (AGENT_MODEL=mock:quote-demo): writes a bathroom-refit quote with every block, no API key.
// Every batch is its own model call (text between them), so each anchors after what is already there.
import { defineMockScript, type MockContext, type MockStep } from "@collarbone/skeleton/testing"

type Item = { type: string } & Record<string, unknown>

const WRITE_MS = 50
const lastId = ({ outline }: MockContext): string | null => outline.at(-1)?.id ?? null
const say = (text: string): MockStep => ({ say: text, chunkMs: 50 })
const write = (...blocks: Item[]): MockStep => ({
  tool: "write_blocks",
  input: (ctx: MockContext) => ({ after: lastId(ctx), blocks }),
  chunkMs: WRITE_MS,
})

export default defineMockScript("quote-demo", [
  [
    say("I will draft the bathroom quote now: cover and scope first."),
    write(
      {
        type: "cover",
        title: "Bathroom refit, first floor",
        client: "Anna and Tom Whitfield",
        siteAddress: "14 Mill Lane, Bristol BS3 4QD",
        quoteNumber: "Q-2026-0142",
        issueDate: "2026-03-02",
        validUntil: "2026-04-01",
        contractor: "Harbour & Hale Building",
        subtitle: "Strip out, re-plumb, tile and fit a new walk-in shower and vanity.",
      },
      { type: "heading", text: "Scope of work", level: 2 },
      {
        type: "paragraph",
        text: "We will remove the existing bathroom, renew the supply and waste pipework, tile the walls and floor and fit a walk-in shower, vanity unit and toilet.",
      },
      {
        type: "bullet",
        text: "Strip out, waste removal and making the room safe",
      },
    ),
    say("Now the priced work."),
    write(
      { type: "bullet", text: "New supply and waste pipework, first fix and second fix" },
      { type: "paragraph", text: "Not included: decoration outside the bathroom, skip permits and any hidden defects found once the floor is up." },
      {
        type: "lineItems",
        title: "Labour",
        currency: "GBP",
        rows: [
          { description: "Strip out existing bathroom and remove waste", quantity: 2, unit: "day", unitPrice: 320 },
          { description: "Re-plumb supply and waste", quantity: 14, unit: "h", unitPrice: 55, note: "Two-man team" },
          { description: "Wall and floor tiling", quantity: 18.5, unit: "m²", unitPrice: 62.5 },
          { description: "Fit walk-in shower, vanity and toilet", quantity: 1, unit: "item", unitPrice: 840 },
        ],
      },
      {
        type: "materialsTable",
        title: "Materials",
        currency: "GBP",
        lines: [
          { description: "Porcelain wall tiles 300 x 600 mm, matt white", code: "TL-PW3060-WH", quantity: 14, unit: "m²", unitPrice: 38.9 },
          { description: "Flexible tile adhesive, 20 kg bag", quantity: 6, unit: "bag", unitPrice: 24.5 },
          {
            description: "Low-profile walk-in shower tray with matching waste, tanking kit and fixing set for a timber floor",
            quantity: 1,
            unit: "item",
            unitPrice: 365,
          },
          { description: "15 mm copper pipe and fittings", quantity: 1, unit: "set", unitPrice: 118 },
        ],
      },
    ),
    say("The schedule, totals and terms."),
    write(
      {
        type: "schedule",
        title: "Programme of works",
        weeks: 6,
        startDate: "2026-04-20",
        phases: [
          { name: "Strip out and make safe", startWeek: 1, weeks: 1 },
          { name: "First fix plumbing and electrics", startWeek: 2, weeks: 2, note: "Water off for one day" },
          { name: "Plaster, tile and floor", startWeek: 3, weeks: 3 },
          { name: "Fit sanitaryware and finish", startWeek: 5, weeks: 2 },
        ],
      },
      {
        type: "totals",
        currency: "GBP",
        vatRate: 20,
        depositPercent: 30,
        note: "Prices are fixed for the work listed.",
      },
      {
        type: "terms",
        paymentTerms:
          "A deposit of 30% is due when you accept this quote. The balance is due within 7 days of completion.",
        clientName: "Anna and Tom Whitfield",
        contractorName: "Harbour & Hale Building",
      },
    ),
    say("The quote is drafted: cover, scope, labour, materials, schedule, totals and terms. Check the prices before you send it."),
  ],
])
