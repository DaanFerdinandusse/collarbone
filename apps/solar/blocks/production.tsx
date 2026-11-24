import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { productionOf } from "./derive"
import { editOnly, formatNumber, labelClass, MONTHS } from "./fields"
import { NumberInput } from "./parts"

const CHART_HEIGHT = 168 // px, the same in every state

export default defineBlock({
  type: "production",
  title: "Yearly production",
  agent: {
    whenToUse:
      "The expected energy production per month as a bar chart, January to December, with the yearly total added up for you. Write only the kWh per kW per year of this site; the months and the yearly total are worked out from the roof layout's system size, so more panels give more kWh with nothing to update here.",
    avoidWhen: "Money (use payback) or the hardware list (use equipment).",
  },
  schema: z.object({
    kwhPerKw: z
      .number()
      .int()
      .min(300)
      .max(2500)
      .describe(
        "Yearly kWh one kW of panels produces at this site: about 850 to 1,000 in northern Europe, more for a south roof with a good tilt, less for north, east or west planes. Not a total: the months and the total follow from it and the roof layout.",
      ),
    usageKwh: z
      .number()
      .int()
      .min(1)
      .max(1000000)
      .optional()
      .describe("The household's yearly electricity use in kWh, to show how much of it the system covers."),
    title: z.string().min(1).max(80).optional().describe("A heading; leave out for 'Yearly production'."),
    note: z.string().min(1).max(300).optional().describe("One sentence on the assumptions, for example the weather data used."),
  }),
  fixtures: {
    typical: {
      kwhPerKw: 920,
      usageKwh: 8200,
      note: "Based on 20 years of weather data for Utrecht and a 2 % loss from the chimney shade.",
    },
    minimal: { kwhPerKw: 300 },
    extreme: {
      title: "What the whole estate will produce in a normal weather year, month by month",
      kwhPerKw: 2500,
      usageKwh: 1000000,
      note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer, then a long sentence on every assumption.",
    },
  },
  // The roof layout the months are worked out from: 20 panels of 420 W = 8.4 kW.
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
  ],
  pdf: { keepTogether: true },
  skeleton: { minHeight: 340 },
  Render({ data, edit, doc }) {
    const { months, total } = productionOf(doc)
    const max = Math.max(...months)

    return (
      <section className="flex flex-col gap-5">
        <div data-assemble="1" className="flex min-w-0 flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h2 className="m-0 min-w-0 font-(family-name:--font-display) text-[26px] font-semibold leading-[1.15] wrap-anywhere">
            {data.title || edit ? (
              <span data-field="title" {...editOnly(data.title)}>
                {edit ? edit.text("title", { placeholder: "Heading (optional)" }) : data.title}
              </span>
            ) : (
              "Yearly production"
            )}
          </h2>
          <p className="m-0 flex min-w-0 flex-col @max-[560px]/doc:items-start items-end">
            <span className={`${labelClass} text-(--color-muted-foreground)`}>Yearly total</span>
            <span className="font-(family-name:--font-display) text-[32px] font-semibold leading-none tabular-nums text-(--color-accent-ink) wrap-anywhere">
              {formatNumber(total)} kWh
            </span>
          </p>
        </div>
        <ol
          data-assemble="2"
          className="m-0 grid list-none grid-cols-12 gap-[3px] border-b border-(--color-border) p-0"
          aria-label="Expected production per month in kWh"
        >
          {months.map((value, index) => {
            const height = max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * CHART_HEIGHT) : 0
            return (
              <li key={index} className="flex min-w-0 flex-col items-center">
                <span
                  className="flex items-end justify-center pb-1 font-(family-name:--font-mono) text-[10px] tabular-nums leading-none text-(--color-muted-foreground) [writing-mode:vertical-rl] [text-orientation:mixed] rotate-180"
                  style={{ height: 52 }}
                >
                  {formatNumber(value)}
                </span>
                <span className="flex items-end" style={{ height: CHART_HEIGHT }}>
                  <span
                    aria-hidden
                    className="block w-[min(18px,100%)] min-w-[10px] rounded-t-[3px] bg-(--color-accent)"
                    style={{ height }}
                  />
                </span>
              </li>
            )
          })}
        </ol>
        <ol aria-hidden className="m-0 -mt-3 grid list-none grid-cols-12 gap-[3px] p-0">
          {MONTHS.map((month) => (
            <li key={month} className={`${labelClass} min-w-0 text-center text-[9px] tracking-normal text-(--color-muted-foreground)`}>
              {month}
            </li>
          ))}
        </ol>
        <p data-assemble="3" className="m-0 font-(family-name:--font-sans) text-[14px] text-(--color-muted-foreground) wrap-anywhere">
          {edit ? (
            <>
              Yield:{" "}
              <NumberInput label="kWh per kW per year" value={data.kwhPerKw} onValue={(v) => v !== undefined && v >= 300 && edit.set({ kwhPerKw: Math.min(2500, v) })} className="w-[7ch]" />{" "}
              kWh per kW per year
            </>
          ) : (
            `Assumes ${formatNumber(data.kwhPerKw)} kWh per kW per year.`
          )}
        </p>
        {data.usageKwh !== undefined ? (
          <p data-assemble="4" data-field="usageKwh" className="m-0 font-(family-name:--font-sans) text-[15px] leading-[1.5] wrap-anywhere">
            Your home uses about {formatNumber(data.usageKwh)} kWh a year; the system covers {formatNumber((total / data.usageKwh) * 100)}% of it.
          </p>
        ) : edit ? (
          <p data-edit-only="" className="m-0 font-(family-name:--font-sans) text-[13px] text-(--color-muted-foreground)">
            Yearly use in kWh: <NumberInput label="Yearly use in kWh" value={undefined} onValue={(v) => v !== undefined && v >= 1 && edit.set({ usageKwh: v })} className="w-[9ch]" />
          </p>
        ) : null}
        {data.note || edit ? (
          <p data-assemble="5" data-field="note" {...editOnly(data.note)} className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.5] wrap-anywhere">
            {edit ? edit.text("note", { placeholder: "The assumptions (optional)", multiline: true }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
