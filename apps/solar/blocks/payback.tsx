import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { productionOf, yearlySavingOf } from "./derive"
import { currencyCode, editOnly, formatMoney, formatNumber, labelClass, PAYBACK_YEARS, paybackModel } from "./fields"
import { NumberInput } from "./parts"

// The curve: cumulative position (minus the cost at year 0, rising with the savings) over 25 years.
const W = 600
const H = 240
const PAD = { left: 12, right: 16, top: 16, bottom: 12 }

function Curve({ cumulative, years }: { cumulative: number[]; years: number | null }) {
  const low = Math.min(...cumulative)
  const high = Math.max(...cumulative, 0)
  const span = high - low || 1
  const x = (year: number) => PAD.left + (year / PAYBACK_YEARS) * (W - PAD.left - PAD.right)
  const y = (value: number) => PAD.top + ((high - value) / span) * (H - PAD.top - PAD.bottom)
  const line = cumulative.map((value, year) => `${year === 0 ? "M" : "L"}${x(year).toFixed(1)} ${y(value).toFixed(1)}`).join(" ")
  const area = `${line} L${x(PAYBACK_YEARS).toFixed(1)} ${y(0).toFixed(1)} L${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative position over 25 years" className="block h-auto w-full">
      <path d={area} className="fill-(--color-clay-wash)" opacity="0.6" />
      <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="stroke-(--color-foreground)" strokeWidth="1" strokeDasharray="4 4" />
      <path d={line} fill="none" className="stroke-(--color-accent)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {years !== null ? (
        <>
          <line x1={x(years)} x2={x(years)} y1={y(0)} y2={H - PAD.bottom} className="stroke-(--color-accent-ink)" strokeWidth="1.5" />
          <circle cx={x(years)} cy={y(0)} r="7" className="fill-(--color-card) stroke-(--color-accent-ink)" strokeWidth="3" />
        </>
      ) : null}
    </svg>
  )
}

const figure =
  "font-(family-name:--font-display) text-[26px] font-semibold leading-none tabular-nums wrap-anywhere"

export default defineBlock({
  type: "payback",
  title: "Payback",
  agent: {
    whenToUse:
      "What the system costs, what it saves per year, and a curve that shows the year it has paid for itself (computed for you over 25 years). The cost is the price of the equipment in the equipment block; the yearly saving is worked out for you from the production block's yearly total times the price per kWh you write; never write the saving or the production figures. The cost is the one number here that financing reads.",
    avoidWhen: "Ways to pay (use financing) or the monthly production (use production).",
  },
  schema: z.object({
    currency: currencyCode,
    cost: z.number().int().min(1).max(10000000).describe("The total cost of the system after any subsidy, in whole currency units."),
    pricePerKwh: z
      .number()
      .min(0.01)
      .max(10)
      .describe("What one kWh of electricity costs the homeowner, in the document's currency, for example 0.28. The yearly saving is this times the yearly production."),
    selfUsePercent: z
      .number()
      .min(1)
      .max(100)
      .optional()
      .describe("The share of the production the household uses itself, in percent; leave out when all of it counts."),
    priceRise: z
      .number()
      .min(0)
      .max(20)
      .optional()
      .describe("Yearly rise of the electricity price in percent, for example 3; leave out for no rise."),
    title: z.string().min(1).max(80).optional().describe("A heading; leave out for 'Payback'."),
    note: z.string().min(1).max(300).optional().describe("One sentence on what the figures assume."),
  }),
  fixtures: {
    typical: {
      currency: "EUR",
      cost: 14800,
      pricePerKwh: 0.31,
      selfUsePercent: 60,
      priceRise: 3,
      note: "Assumes the typical weekday use of a family of four.",
    },
    minimal: { currency: "EUR", cost: 9000, pricePerKwh: 0.1 },
    extreme: {
      title: "How the whole investment pays for itself over the lifetime of the system",
      currency: "CHF",
      cost: 10000000,
      pricePerKwh: 0.01,
      priceRise: 20,
      note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer, then a long sentence on every assumption behind the figures.",
    },
  },
  // The blocks the saving is read from: the roof layout (20 panels of 420 W = 8.4 kW) and the production at 920 kWh per kW
  // (7,728 kWh a year).
  fixtureDoc: [
    {
      type: "roofLayout",
      data: {
        planes: [
          { label: "South roof", panels: 12, columns: 4, orientation: "south", tilt: 35 },
          { label: "Garage", panels: 8, columns: 4, orientation: "west", tilt: 20 },
        ],
        panelWatts: 420,
      },
    },
    { type: "production", data: { kwhPerKw: 920 } },
  ],
  pdf: { keepTogether: true },
  skeleton: { minHeight: 420 },
  Render({ data, edit, doc }) {
    const yearlySaving = yearlySavingOf(doc, data.pricePerKwh, data.selfUsePercent)
    const model = paybackModel(data.cost, yearlySaving, data.priceRise)
    const finalPosition = model.cumulative[PAYBACK_YEARS] ?? 0
    const year = model.years === null ? null : Math.max(1, Math.ceil(model.years))

    return (
      <section className="flex flex-col gap-5">
        <h2 data-assemble="1" className="m-0 font-(family-name:--font-display) text-[26px] font-semibold leading-[1.15] wrap-anywhere">
          {data.title || edit ? (
            <span data-field="title" {...editOnly(data.title)}>
              {edit ? edit.text("title", { placeholder: "Heading (optional)" }) : data.title}
            </span>
          ) : (
            "Payback"
          )}
        </h2>
        <dl data-assemble="2" className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-x-6 gap-y-4 border-y border-(--color-hairline) py-4">
          <div className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>System cost</dt>
            <dd className={`${figure} m-0 mt-2`}>
              {edit ? (
                <NumberInput label="System cost" value={data.cost} onValue={(v) => v !== undefined && v >= 1 && edit.set({ cost: Math.min(10000000, v) })} className="w-[9ch] font-semibold" />
              ) : (
                formatMoney(data.cost, data.currency)
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>Saving per year</dt>
            <dd className={`${figure} m-0 mt-2`}>
              {formatMoney(yearlySaving, data.currency)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>Paid back</dt>
            <dd className={`${figure} m-0 mt-2 text-(--color-accent-ink)`}>
              {year === null ? `After year ${PAYBACK_YEARS}` : `In year ${formatNumber(year)}`}
            </dd>
          </div>
        </dl>
        <div data-assemble="3" className="flex flex-col gap-2">
          <Curve cumulative={model.cumulative} years={model.years} />
          <p className={`${labelClass} m-0 flex min-w-0 flex-wrap justify-between gap-x-4 text-(--color-muted-foreground)`}>
            <span>Year 0</span>
            <span>Year {PAYBACK_YEARS}</span>
          </p>
        </div>
        <p data-assemble="4" className="m-0 font-(family-name:--font-sans) text-[15px] leading-[1.5] wrap-anywhere">
          {model.years === null
            ? `The savings do not cover the cost within ${PAYBACK_YEARS} years.`
            : `The system has paid for itself after ${formatNumber(model.years, 1)} years. After ${PAYBACK_YEARS} years you are ${formatMoney(Math.round(finalPosition), data.currency)} ahead.`}
        </p>
        <p data-assemble="5" className="m-0 font-(family-name:--font-sans) text-[14px] text-(--color-muted-foreground) wrap-anywhere">
          {edit ? (
            <>
              Price per kWh:{" "}
              <NumberInput label="Price per kWh" integer={false} value={data.pricePerKwh} onValue={(v) => v !== undefined && v >= 0.01 && edit.set({ pricePerKwh: Math.min(10, v) })} className="w-[7ch]" />
              {" "}and share used at home:{" "}
              <NumberInput label="Share used at home in percent" integer={false} value={data.selfUsePercent} onValue={(v) => edit.set({ selfUsePercent: v === undefined ? undefined : Math.min(100, Math.max(1, v)) })} className="w-[5ch]" />%
            </>
          ) : (
            <>
              <span data-field="pricePerKwh">
                Based on {formatNumber(productionOf(doc).total)} kWh a year at {formatMoney(data.pricePerKwh, data.currency)} per kWh
              </span>
              {data.selfUsePercent !== undefined ? (
                <span data-field="selfUsePercent">, {formatNumber(data.selfUsePercent, Number.isInteger(data.selfUsePercent) ? 0 : 1)}% used at home</span>
              ) : null}
              .
            </>
          )}
        </p>
        {data.priceRise !== undefined || edit ? (
          <p data-assemble="6" data-field="priceRise" {...editOnly(data.priceRise)} className="m-0 font-(family-name:--font-sans) text-[14px] text-(--color-muted-foreground) wrap-anywhere">
            {edit ? (
              <>
                Electricity price rise per year:{" "}
                <NumberInput label="Price rise in percent" integer={false} value={data.priceRise} onValue={(v) => edit.set({ priceRise: v === undefined ? undefined : Math.min(20, Math.max(0, v)) })} />%
              </>
            ) : (
              `Assumes the electricity price rises ${formatNumber(data.priceRise ?? 0, Number.isInteger(data.priceRise) ? 0 : 1)}% a year.`
            )}
          </p>
        ) : null}
        {data.note || edit ? (
          <p data-assemble="7" data-field="note" {...editOnly(data.note)} className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.5] wrap-anywhere">
            {edit ? edit.text("note", { placeholder: "What the figures assume (optional)", multiline: true }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
