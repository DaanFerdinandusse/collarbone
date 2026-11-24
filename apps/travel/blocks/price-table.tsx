import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { currencyCode, formatMoney } from "./fields"
import { editOnly, overlay } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
// Text areas sized to their content, so a long line wraps in the editor as it does when read.
const wrapping = "block resize-none [field-sizing:content]"
const quietInput =
  "border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"

const row = z.object({
  label: z.string().min(1).max(160),
  amount: z.number().min(-10_000_000).max(10_000_000).describe("In the table's currency; negative for a discount."),
  note: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe("A short qualifier, for example '3 nights, breakfast included'."),
})

const list = z.array(z.string().min(1).max(120)).max(12)

export default defineBlock({
  type: "priceTable",
  title: "Price table",
  agent: {
    whenToUse:
      "The trip's price: one row per stay, transport leg, activity or fee, in one currency, with what is and is not included. The total is added up for you. Usually one, after the last day.",
    avoidWhen: "A single price (put it on its stay or activity) or prices in more than one currency.",
  },
  schema: z.object({
    title: z.string().min(1).max(80).optional(),
    currency: currencyCode,
    rows: z.array(row).min(1).max(40),
    travellers: z.number().int().min(2).max(60).optional().describe("When set, the total per person is shown too."),
    included: list.optional(),
    excluded: list.optional(),
  }),
  fixtures: {
    typical: {
      title: "Your trip at a glance",
      currency: "EUR",
      travellers: 2,
      rows: [
        { label: "Casa do Largo, Lisbon", amount: 720, note: "3 nights, deluxe room, breakfast" },
        { label: "Quinta da Ribeira, Douro valley", amount: 580, note: "2 nights, river-view room, half board" },
        { label: "Pena Palace with a private guide", amount: 190, note: "2 people" },
        { label: "Train Lisbon to Porto, comfort class", amount: 76 },
        { label: "Private transfers", amount: 260, note: "Airport, Sintra and Douro" },
        { label: "Advisor's planning fee", amount: 150 },
      ],
      included: ["Breakfast every day", "All transfers", "Guided visit of Pena Palace"],
      excluded: ["Flights", "Lunches and most dinners", "Travel insurance"],
    },
    minimal: { currency: "EUR", rows: [{ label: "Hotel", amount: 120 }] },
    extreme: {
      title: "Complete price breakdown for the family reunion tour, taxes and fees included",
      currency: "CHF",
      travellers: 60,
      rows: Array.from({ length: 40 }, (_, index) => ({
        label:
          index === 0
            ? "Schlosshotel Kronberg (Hotel Friedrichshof) Kronberg im Taunus, Donnersmarckstrasse-Panoramasuite-mit-Gartenzugang"
            : `Line ${index + 1}: private guided excursion with transport and tasting`,
        amount: index === 1 ? -9_999_999.99 : 249_999.95,
        ...(index % 3 === 0
          ? { note: "Per room, per night, city tax and resort fee included, payable on arrival" }
          : {}),
      })),
      included: Array.from({ length: 12 }, (_, index) =>
        index === 0
          ? "Allinclusiveaccessiblewheelchairfriendlytransportationbetweeneveryhotelandeveryactivitydaily"
          : `Included item ${index + 1}`,
      ),
      excluded: Array.from({ length: 12 }, (_, index) => `Excluded item ${index + 1}, which nobody ever reads`),
    },
  },
  pdf: { splitAt: "[data-row]" },
  skeleton: { minHeight: 260 },
  Render({ data, edit }) {
    const total = data.rows.reduce((sum, item) => sum + item.amount, 0)
    const money = (amount: number) => formatMoney(amount, data.currency)
    const setRow = (index: number, patch: Partial<z.output<typeof row>>) =>
      edit?.set({ rows: data.rows.map((item, i) => (i === index ? { ...item, ...patch } : item)) })
    const lists = [
      { key: "included" as const, heading: "Included", items: data.included ?? [] },
      { key: "excluded" as const, heading: "Not included", items: data.excluded ?? [] },
    ].filter((group) => edit || group.items.length > 0)

    return (
      <section className="flex flex-col">
        {data.title || edit ? (
          <h3
            data-assemble="1"
            data-field="title"
            {...editOnly(data.title)}
            className="m-0 mb-4 break-after-avoid font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--color-foreground) text-balance wrap-anywhere"
          >
            {edit ? edit.text("title", { placeholder: "Title (optional)" }) : data.title}
          </h3>
        ) : null}

        <div data-assemble="2" className="flex flex-col border-t border-(--color-foreground)">
          {data.rows.map((item, index) => (
            <div
              key={index}
              data-row
              className={`grid break-inside-avoid ${edit ? "grid-cols-[minmax(0,1fr)_auto_1.25rem]" : "grid-cols-[minmax(0,1fr)_auto]"} items-baseline gap-x-6 border-b border-(--color-hairline) py-3 @max-[560px]/doc:gap-x-3`}
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-(family-name:--font-document) text-[17px] leading-[1.35] text-(--color-foreground) wrap-anywhere">
                  {edit ? (
                    <textarea
                      aria-label={`Line ${index + 1}`}
                      defaultValue={item.label}
                      rows={1}
                      onChange={(event) =>
                        event.currentTarget.value && setRow(index, { label: event.currentTarget.value })
                      }
                      className={`${quietInput} ${wrapping} w-full`}
                    />
                  ) : (
                    item.label
                  )}
                </span>
                {item.note || edit ? (
                  <span
                    data-field={`rows.${index}.note`}
                    {...editOnly(item.note)}
                    className="font-(family-name:--font-sans) text-[12.5px] leading-snug text-(--color-muted-foreground) wrap-anywhere"
                  >
                    {edit ? (
                      <textarea
                        aria-label={`Note for line ${index + 1}`}
                        defaultValue={item.note}
                        placeholder="Note"
                        rows={1}
                        onChange={(event) => setRow(index, { note: event.currentTarget.value || undefined })}
                        className={`${quietInput} ${wrapping} w-full`}
                      />
                    ) : (
                      item.note
                    )}
                  </span>
                ) : null}
              </div>
              <span className="text-right font-(family-name:--font-sans) text-[15px] font-medium text-(--color-foreground) tabular-nums lining-nums wrap-anywhere">
                {edit ? (
                  <input
                    aria-label={`Amount for line ${index + 1}`}
                    type="number"
                    defaultValue={item.amount}
                    onChange={(event) => {
                      const value = event.currentTarget.valueAsNumber
                      if (Number.isFinite(value)) setRow(index, { amount: value })
                    }}
                    className={`${quietInput} w-[9ch] text-right`}
                  />
                ) : (
                  money(item.amount)
                )}
              </span>
              {edit && data.rows.length > 1 ? (
                <button
                  {...overlay}
                  type="button"
                  aria-label={`Remove line ${index + 1}`}
                  onClick={() => edit.set({ rows: data.rows.filter((_, i) => i !== index) })}
                  className="text-[15px] leading-none text-(--color-faint)"
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
          {edit && data.rows.length < 40 ? (
            <button
              data-edit-only
              type="button"
              onClick={() => edit.set({ rows: [...data.rows, { label: "New line", amount: 0 }] })}
              className={`${label} self-start py-3 text-(--color-accent-ink)`}
            >
              + Add a line
            </button>
          ) : null}

          <div
            data-row
            className="grid break-inside-avoid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-(--color-foreground) pt-4"
          >
            <span className="font-(family-name:--font-display) text-[19px] font-semibold text-(--color-foreground)">
              Total
            </span>
            <span className="text-right font-(family-name:--font-display) text-[26px] font-semibold leading-none text-(--color-foreground) tabular-nums lining-nums wrap-anywhere">
              {money(total)}
            </span>
            {data.travellers ? (
              <span
                data-field="travellers"
                className={`${label} col-span-2 pt-2 text-right text-(--color-muted-foreground)`}
              >
                {money(Math.round((total / data.travellers) * 100) / 100)} per person
              </span>
            ) : null}
          </div>
        </div>

        {lists.length > 0 ? (
          <div
            data-assemble="3"
            data-row
            {...editOnly([...(data.included ?? []), ...(data.excluded ?? [])])}
            className="mt-7 grid break-inside-avoid grid-cols-2 gap-x-8 gap-y-6 @max-[560px]/doc:grid-cols-1"
          >
            {lists.map((group) => (
              <div key={group.key} data-field={group.key} {...editOnly(group.items)} className="flex min-w-0 flex-col gap-2.5">
                <h4
                  className={`${label} m-0 ${group.key === "included" ? "text-(--color-accent-ink)" : "text-(--color-muted-foreground)"}`}
                >
                  {group.heading}
                </h4>
                {edit ? (
                  <textarea
                    aria-label={group.heading}
                    defaultValue={group.items.join("\n")}
                    placeholder="One item per line"
                    rows={Math.max(3, group.items.length + 1)}
                    onChange={(event) => {
                      const items = event.currentTarget.value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean)
                      edit.set({ [group.key]: items.length > 0 ? items.slice(0, 12) : undefined })
                    }}
                    className="w-full resize-y rounded-[7px] border border-dotted border-(--color-border) bg-transparent p-2 font-(family-name:--font-sans) text-[14px] leading-snug text-(--color-foreground)"
                  />
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {group.items.map((item, index) => (
                      <li
                        key={index}
                        className="grid grid-cols-[0.75rem_minmax(0,1fr)] gap-2 font-(family-name:--font-sans) text-[14px] leading-snug text-(--color-foreground) wrap-anywhere"
                      >
                        <span
                          aria-hidden
                          className={group.key === "included" ? "text-(--color-accent-ink)" : "text-(--color-faint)"}
                        >
                          {group.key === "included" ? "+" : "–"}
                        </span>
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        ) : null}
      </section>
    )
  },
})
