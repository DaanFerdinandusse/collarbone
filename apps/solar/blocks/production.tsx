import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { editOnly, formatNumber, labelClass, MONTHS } from "./fields"
import { NumberInput } from "./parts"

const CHART_HEIGHT = 168 // px, the same in every state

export default defineBlock({
  type: "production",
  title: "Yearly production",
  agent: {
    whenToUse:
      "The expected energy production per month as a bar chart, January to December, with the yearly total added up for you. The months follow from the system size, the orientation and tilt of the roof layout: more panels mean proportionally more kWh.",
    avoidWhen: "Money (use payback) or the hardware list (use equipment).",
  },
  schema: z.object({
    months: z
      .array(z.number().int().min(0).max(100000))
      .length(12)
      .describe("Expected production in kWh for January to December, exactly 12 numbers."),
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
      months: [310, 520, 860, 1180, 1420, 1500, 1510, 1330, 1000, 640, 330, 240],
      usageKwh: 8200,
      note: "Based on 20 years of weather data for Utrecht and a 2 % loss from the chimney shade.",
    },
    minimal: { months: [100, 200, 300, 400, 500, 600, 600, 500, 400, 300, 200, 100] },
    extreme: {
      title: "What the whole estate will produce in a normal weather year, month by month",
      months: [99999, 100000, 0, 1, 12345, 54321, 100000, 99999, 8, 70000, 999, 100000],
      usageKwh: 1000000,
      note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer, then a long sentence on every assumption.",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 340 },
  Render({ data, edit }) {
    const total = data.months.reduce((sum, value) => sum + value, 0)
    const max = Math.max(...data.months)
    const setMonth = (index: number, value: number) =>
      edit?.set({ months: data.months.map((m, i) => (i === index ? value : m)) })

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
          {data.months.map((value, index) => {
            const height = max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * CHART_HEIGHT) : 0
            return (
              <li key={index} className="flex min-w-0 flex-col items-center">
                <span
                  className="flex items-end justify-center pb-1 font-(family-name:--font-mono) text-[10px] tabular-nums leading-none text-(--color-muted-foreground) [writing-mode:vertical-rl] [text-orientation:mixed] rotate-180"
                  style={{ height: 52 }}
                >
                  {edit ? (
                    <NumberInput
                      label={`${MONTHS[index]} kWh`}
                      value={value}
                      onValue={(v) => v !== undefined && v >= 0 && setMonth(index, Math.min(100000, v))}
                      className="h-[48px] w-full min-w-0 px-0 text-center [writing-mode:vertical-rl]"
                    />
                  ) : (
                    formatNumber(value)
                  )}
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
        {data.usageKwh !== undefined ? (
          <p data-assemble="3" data-field="usageKwh" className="m-0 font-(family-name:--font-sans) text-[15px] leading-[1.5] wrap-anywhere">
            Your home uses about {formatNumber(data.usageKwh)} kWh a year; the system covers {formatNumber((total / data.usageKwh) * 100)}% of it.
          </p>
        ) : edit ? (
          <p data-edit-only="" className="m-0 font-(family-name:--font-sans) text-[13px] text-(--color-muted-foreground)">
            Yearly use in kWh: <NumberInput label="Yearly use in kWh" value={undefined} onValue={(v) => v !== undefined && v >= 1 && edit.set({ usageKwh: v })} className="w-[9ch]" />
          </p>
        ) : null}
        {data.note || edit ? (
          <p data-assemble="4" data-field="note" {...editOnly(data.note)} className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.5] wrap-anywhere">
            {edit ? edit.text("note", { placeholder: "The assumptions (optional)", multiline: true }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
