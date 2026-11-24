import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { editOnly } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"

const stat = z.object({
  value: z.string().min(1).max(24).describe("The figure as it should read, for example '5', '€ 6,480' or '2 + 1'."),
  label: z.string().min(1).max(40).describe("What the figure counts, for example 'Nights'."),
})

export default defineBlock({
  type: "statStrip",
  title: "Key figures",
  agent: {
    whenToUse:
      "A row of 2 to 6 headline figures right under the cover: nights, cities, flights or train rides, total price. Use the same totals the price table adds up.",
    avoidWhen: "Prices per line item (use priceTable) or anything that needs a sentence.",
  },
  schema: z.object({
    title: z.string().min(1).max(80).optional().describe("A small label above the figures; usually left out."),
    stats: z.array(stat).min(2).max(6),
  }),
  fixtures: {
    typical: {
      stats: [
        { value: "5", label: "Nights" },
        { value: "3", label: "Cities" },
        { value: "2", label: "Train rides" },
        { value: "€6,480", label: "Total for two" },
      ],
    },
    minimal: {
      stats: [
        { value: "2", label: "Nights" },
        { value: "1", label: "City" },
      ],
    },
    extreme: {
      title: "The whole family reunion in numbers, from the first ferry to the last dinner",
      stats: [
        { value: "21", label: "Nights" },
        { value: "CHF 1,284,500", label: "Total for the extended family group" },
        { value: "11", label: "Cities, towns and villages" },
        { value: "Unbreakablevalue", label: "Supercalifragilisticexpialidocious" },
        { value: "14", label: "Flights, trains, ferries and transfers" },
        { value: "3 + 2", label: "Adults and children" },
      ],
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 112 },
  Render({ data, edit }) {
    const setStat = (index: number, patch: Partial<z.output<typeof stat>>) =>
      edit?.set({ stats: data.stats.map((item, i) => (i === index ? { ...item, ...patch } : item)) })

    return (
      <section className="flex flex-col gap-3">
        {data.title || edit ? (
          <p data-assemble="1" data-field="title" {...editOnly(data.title)} className={`${label} m-0 text-(--color-accent-ink) wrap-anywhere`}>
            {edit ? edit.text("title", { placeholder: "Label (optional)" }) : data.title}
          </p>
        ) : null}
        <dl
          data-assemble="2"
          className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] overflow-hidden border-y border-(--color-hairline)"
        >
          {data.stats.map((item, index) => (
            <div
              key={index}
              className="-ml-px -mt-px flex min-w-0 flex-col items-center gap-2 border-l border-t border-(--color-hairline) px-3 py-5 text-center"
            >
              <dt className={`${label} order-2 text-(--color-muted-foreground) wrap-anywhere`}>
                {edit ? (
                  <input
                    aria-label={`Label ${index + 1}`}
                    defaultValue={item.label}
                    onChange={(event) =>
                      event.currentTarget.value && setStat(index, { label: event.currentTarget.value })
                    }
                    className="w-full border-0 bg-transparent p-0 text-center uppercase text-inherit [font:inherit] [letter-spacing:inherit]"
                  />
                ) : (
                  item.label
                )}
              </dt>
              <dd className="order-1 m-0 font-(family-name:--font-display) text-[30px] font-semibold leading-none tracking-[-0.01em] text-(--color-foreground) tabular-nums lining-nums wrap-anywhere @max-[560px]/doc:text-[26px]">
                {edit ? (
                  <input
                    aria-label={`Figure ${index + 1}`}
                    defaultValue={item.value}
                    onChange={(event) =>
                      event.currentTarget.value && setStat(index, { value: event.currentTarget.value })
                    }
                    className="w-full border-0 bg-transparent p-0 text-center text-inherit [font:inherit]"
                  />
                ) : (
                  item.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    )
  },
})
