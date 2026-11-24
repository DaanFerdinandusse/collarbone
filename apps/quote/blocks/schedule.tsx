import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { formatDate, formatWeeks, isoDate } from "./fields"
import { DateField, editOnly, overlay } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
const quietInput =
  "min-w-0 border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"

const phase = z.object({
  name: z.string().min(1).max(100).describe("One phase of the job, for example 'First fix plumbing'."),
  startWeek: z.number().int().min(1).max(20).describe("The week the phase starts; week 1 is the first week of the job."),
  weeks: z.number().int().min(1).max(20).describe("How many weeks the phase lasts."),
  note: z.string().min(1).max(160).optional().describe("A short qualifier, for example 'Kitchen unusable'."),
})

export default defineBlock({
  type: "schedule",
  title: "Schedule",
  agent: {
    whenToUse:
      "The phases of the job as bars across the weeks: one phase per bar, with its first week and length. Exactly one, after the priced work and before the totals.",
    avoidWhen: "A list of tasks without timing (use bullets) or a single start date (put it in a paragraph).",
  },
  schema: z
    .object({
      title: z.string().min(1).max(80).optional().describe("For example 'Programme of works'."),
      weeks: z.number().int().min(1).max(20).describe("The length of the whole job in weeks."),
      startDate: isoDate.optional().describe("The planned first day on site. Leave out when not agreed."),
      phases: z.array(phase).min(1).max(12),
    })
    .refine((schedule) => schedule.phases.every((item) => item.startWeek + item.weeks - 1 <= schedule.weeks), {
      message: "a phase ends after the last week",
      path: ["phases"],
    }),
  fixtures: {
    typical: {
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
    minimal: { weeks: 1, phases: [{ name: "Fit hatch", startWeek: 1, weeks: 1 }] },
    extreme: {
      title: "Programme of works for the complete refurbishment of the east and west wings",
      weeks: 20,
      startDate: "2026-12-28",
      phases: Array.from({ length: 12 }, (_, index) => ({
        name:
          index === 0
            ? "Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexp"
            : `Phase ${index + 1}: remove, store and refit the original oak panelling and lime plaster`,
        startWeek: index + 1,
        weeks: 9,
        note: "Access through the courtyard only; noisy work between 09:00 and 16:00",
      })),
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 280 },
  Render({ data, edit }) {
    const weekNumbers = Array.from({ length: data.weeks }, (_, index) => index + 1)
    const track = { gridTemplateColumns: `repeat(${data.weeks}, minmax(0, 1fr))` }
    const setPhase = (index: number, patch: Partial<z.output<typeof phase>>) =>
      edit?.set({ phases: data.phases.map((item, i) => (i === index ? { ...item, ...patch } : item)) })
    const whole = (index: number, field: "startWeek" | "weeks", name: string, value: number) => (
      <input
        aria-label={`${name} of phase ${index + 1}`}
        type="number"
        min={1}
        max={20}
        defaultValue={value}
        onChange={(event) => {
          const next = event.currentTarget.valueAsNumber
          if (Number.isInteger(next) && next >= 1 && next <= 20) setPhase(index, { [field]: next })
        }}
        className={`${quietInput} w-[3ch] text-right`}
      />
    )

    return (
      <section className="flex flex-col">
        {data.title || edit ? (
          <h3
            data-field="title"
            data-assemble="1"
            {...editOnly(data.title)}
            className="m-0 mb-1 break-after-avoid font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--doc-heading) text-balance wrap-anywhere"
          >
            {edit ? edit.text("title", { placeholder: "Title (optional)" }) : data.title}
          </h3>
        ) : null}
        <p data-assemble="1" className={`${label} m-0 mb-4 text-(--doc-graphite) wrap-anywhere`}>
          {data.weeks === 1 ? "1 week" : `${data.weeks} weeks`}
          {data.startDate || edit ? (
            <span data-field="startDate" {...editOnly(data.startDate)}>
              <span aria-hidden> · </span>
              {edit ? (
                <DateField
                  value={data.startDate}
                  label="Start date"
                  format={(iso) => `from ${formatDate(iso)}`}
                  onChange={(value) => edit.set({ startDate: value })}
                />
              ) : (
                data.startDate && `from ${formatDate(data.startDate)}`
              )}
            </span>
          ) : null}
          {edit ? (
            <label className="ml-3 normal-case tracking-normal">
              Weeks{" "}
              <input
                aria-label="Total weeks"
                type="number"
                min={1}
                max={20}
                defaultValue={data.weeks}
                onChange={(event) => {
                  const next = event.currentTarget.valueAsNumber
                  if (Number.isInteger(next) && next >= 1 && next <= 20) edit.set({ weeks: next })
                }}
                className={`${quietInput} w-[3ch] text-right`}
              />
            </label>
          ) : null}
        </p>

        <div data-assemble="2" className="flex flex-col border-t border-(--doc-ink)">
          <div data-row className="grid break-inside-avoid gap-x-px border-b border-(--doc-line) py-2" style={track}>
            {weekNumbers.map((week) => (
              <span key={week} className={`${label} min-w-0 text-center text-(--doc-graphite)`}>
                {week}
              </span>
            ))}
          </div>
          {data.phases.map((item, index) => (
            <div
              key={index}
              data-row
              className="relative flex break-inside-avoid flex-col gap-1.5 border-b border-(--doc-hairline) py-3"
            >
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <span className="min-w-0 font-(family-name:--font-document) text-[17px] leading-[1.3] text-(--doc-ink) wrap-anywhere">
                  {edit ? (
                    <textarea
                      aria-label={`Name of phase ${index + 1}`}
                      defaultValue={item.name}
                      rows={1}
                      onChange={(event) => event.currentTarget.value && setPhase(index, { name: event.currentTarget.value })}
                      className={`${quietInput} block w-full resize-none [field-sizing:content]`}
                    />
                  ) : (
                    item.name
                  )}
                </span>
                <span className={`${label} min-w-0 text-(--doc-graphite) wrap-anywhere`}>
                  {edit ? (
                    <>
                      Week {whole(index, "startWeek", "First week", item.startWeek)} for{" "}
                      {whole(index, "weeks", "Length in weeks", item.weeks)}
                    </>
                  ) : (
                    formatWeeks(item.startWeek, item.weeks)
                  )}
                </span>
              </div>
              <div className="grid h-3 gap-x-px rounded-[3px] bg-(--doc-wash)" style={track} aria-hidden>
                <div
                  className="rounded-[3px] bg-(--doc-accent-ink)"
                  style={{ gridColumn: `${item.startWeek} / span ${item.weeks}` }}
                />
              </div>
              {item.note || edit ? (
                <span
                  data-field={`phases.${index}.note`}
                  {...editOnly(item.note)}
                  className="font-(family-name:--font-sans) text-[12.5px] leading-snug text-(--doc-graphite) wrap-anywhere"
                >
                  {edit ? (
                    <input
                      aria-label={`Note for phase ${index + 1}`}
                      defaultValue={item.note}
                      placeholder="Note"
                      onChange={(event) => setPhase(index, { note: event.currentTarget.value || undefined })}
                      className={`${quietInput} w-full`}
                    />
                  ) : (
                    item.note
                  )}
                </span>
              ) : null}
              {edit && data.phases.length > 1 ? (
                <button
                  {...overlay}
                  type="button"
                  aria-label={`Remove phase ${index + 1}`}
                  onClick={() => edit.set({ phases: data.phases.filter((_, i) => i !== index) })}
                  className="absolute top-1 right-0 text-[15px] leading-none text-(--doc-faint)"
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
          {edit && data.phases.length < 12 ? (
            <button
              data-edit-only
              type="button"
              onClick={() => edit.set({ phases: [...data.phases, { name: "New phase", startWeek: 1, weeks: 1 }] })}
              className={`${label} self-start py-3 text-(--doc-accent-ink)`}
            >
              + Add a phase
            </button>
          ) : null}
        </div>
      </section>
    )
  },
})
