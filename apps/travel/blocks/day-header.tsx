import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { formatDate, isoDate } from "./fields"
import { DateField, MetaLine, editOnly, facts } from "./meta"

const label = "font-(family-name:--font-mono) text-[10.5px] font-medium uppercase leading-[1.3] tracking-[0.14em]"

export default defineBlock({
  type: "dayHeader",
  title: "Day",
  agent: {
    whenToUse:
      "Opens one day of the trip: day number, date, place and a one-line summary. Write one before each day's stays, activities and transport, in day order.",
    avoidWhen: "A heading inside a day (use a heading text block) or the trip's opening (use cover).",
  },
  schema: z.object({
    day: z.number().int().min(1).max(366).describe("The day number, starting at 1."),
    title: z.string().min(1).max(100).describe("A short name for the day, for example 'Into the hills of Sintra'."),
    date: isoDate.optional(),
    location: z.string().min(1).max(100).optional().describe("Where the day is spent, for example 'Sintra'."),
    summary: z.string().min(1).max(240).optional().describe("One sentence on the shape of the day."),
  }),
  fixtures: {
    typical: {
      day: 3,
      title: "Into the hills of Sintra",
      date: "2027-05-16",
      location: "Sintra",
      summary: "A palace in the clouds in the morning, a long lunch, and an easy evening back in Lisbon.",
    },
    minimal: { day: 1, title: "Arrival" },
    extreme: {
      day: 366,
      title: "Vila Nova de Foz Côa to Freixo de Espada à Cinta along the international Douro gorge",
      date: "2028-02-29",
      location: "Parque Natural do Douro Internacional, Miranda do Douro, Trás-os-Montes e Alto Douro",
      summary:
        "PneumonoultramicroscopicsilicovolcanoconiosisHippopotomonstrosesquippedaliophobiaFloccinaucinihilipilification is how long this summary's longest word is, before the day finally begins.",
    },
  },
  pdf: { keepTogether: true, keepWithNext: true },
  skeleton: { minHeight: 120 },
  Render({ data, edit }) {
    const meta = facts([
      ["date", data.date ? formatDate(data.date, "long") : null],
      ["location", data.location],
    ])

    return (
      <header className="flex flex-col gap-3 border-t border-(--color-border) pt-7">
        <div data-assemble="1" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <span className={`${label} rounded-full bg-(--color-clay-wash) px-2.5 py-1 text-(--color-accent-ink)`}>
            Day{" "}
            {edit ? (
              <input
                aria-label="Day number"
                type="number"
                min={1}
                defaultValue={data.day}
                onChange={(event) => {
                  const value = event.currentTarget.valueAsNumber
                  if (Number.isInteger(value) && value >= 1) edit.set({ day: value })
                }}
                className="w-[3ch] border-0 bg-transparent p-0 text-inherit [font:inherit]"
              />
            ) : (
              data.day
            )}
          </span>
          {edit ? (
            <span className={`${label} flex flex-wrap items-center gap-2 text-(--color-muted-foreground)`}>
              <DateField
                value={data.date}
                label="Date"
                format={(iso) => formatDate(iso, "long")}
                onChange={(date) => edit.set({ date })}
              />
              <span {...editOnly(data.location)} className="flex items-center gap-2">
                <span aria-hidden>·</span>
                {edit.text("location", { placeholder: "Place" })}
              </span>
            </span>
          ) : (
            <MetaLine items={meta} className={`${label} m-0 min-w-0 text-(--color-muted-foreground) wrap-anywhere`} />
          )}
        </div>
        <h2
          data-assemble="2"
          className="m-0 font-(family-name:--font-display) text-[28px] font-semibold leading-[1.12] tracking-[-0.01em] text-(--color-foreground) text-balance wrap-anywhere @max-[560px]/doc:text-[24px]"
        >
          {edit ? edit.text("title", { placeholder: "Name the day" }) : data.title}
        </h2>
        {data.summary || edit ? (
          <p
            data-assemble="3"
            data-field="summary"
            {...editOnly(data.summary)}
            className="m-0 max-w-[60ch] font-(family-name:--font-document) text-[18px] leading-[1.45] text-(--color-muted-foreground) text-pretty wrap-anywhere"
          >
            {edit
              ? edit.text("summary", { placeholder: "One sentence on the shape of the day", multiline: true })
              : data.summary}
          </p>
        ) : null}
      </header>
    )
  },
})
