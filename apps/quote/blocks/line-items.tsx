import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { currencyCode, formatMoney, formatNumber, lineTotal, sum } from "./fields"
import { editOnly, overlay } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
// Text areas sized to their content, so a long line wraps in the editor as it does when read.
const wrapping = "block resize-none [field-sizing:content]"
const quietInput =
  "min-w-0 border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"
// One grid for the header and every row. Narrow: the description takes its own line above the four figures.
const columns =
  "grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_7rem_7.5rem] gap-x-4 @max-[560px]/doc:grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,4fr)_minmax(0,4fr)] @max-[560px]/doc:gap-x-2"
const description = "@max-[560px]/doc:col-span-4"
const figure =
  "min-w-0 font-(family-name:--font-sans) text-[14.5px] text-(--doc-ink) tabular-nums lining-nums wrap-anywhere"

const row = z.object({
  description: z.string().min(1).max(200).describe("The work or item, for example 'Fit and tile walk-in shower'."),
  quantity: z.number().positive().max(100_000).describe("How many units; decimals allowed (2.5 days)."),
  unit: z.string().min(1).max(20).describe("The unit: h, day, m², m, item, set."),
  unitPrice: z.number().min(0).max(1_000_000).describe("Price of one unit, before VAT, in the block's currency."),
  note: z.string().min(1).max(200).optional().describe("A short qualifier, for example 'incl. waterproofing'."),
})

export default defineBlock({
  type: "lineItems",
  title: "Line items",
  agent: {
    whenToUse:
      "A priced table of work: labour hours or days, or any priced work or item, one row per line with quantity, unit and unit price. The line totals and the section total are added up for you. One block per kind of work (for example Labour, then Fixtures).",
    avoidWhen:
      "Prose about the scope (use a paragraph), the subtotal, VAT or the deposit (use totals) or the phases of the job (use schedule).",
  },
  schema: z.object({
    title: z.string().min(1).max(80).optional().describe("What the table covers, for example 'Labour'."),
    currency: currencyCode,
    rows: z.array(row).min(1).max(40),
  }),
  fixtures: {
    typical: {
      title: "Labour",
      currency: "GBP",
      rows: [
        { description: "Strip out existing bathroom and remove waste", quantity: 2, unit: "day", unitPrice: 320 },
        { description: "Re-plumb supply and waste", quantity: 14, unit: "h", unitPrice: 55, note: "Two-man team" },
        { description: "Wall and floor tiling", quantity: 18.5, unit: "m²", unitPrice: 62.5 },
        { description: "Fit walk-in shower, vanity and toilet", quantity: 1, unit: "item", unitPrice: 840 },
      ],
    },
    minimal: { currency: "EUR", rows: [{ description: "Fit loft hatch", quantity: 1, unit: "item", unitPrice: 180 }] },
    extreme: {
      title: "Labour and sundries for the complete refurbishment, all trades, all floors",
      currency: "CHF",
      rows: Array.from({ length: 40 }, (_, index) => ({
        description:
          index === 0
            ? "Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexp"
            : `Line ${index + 1}: take down, store and refit the original oak panelling in the east hall with lime plaster`,
        quantity: index === 1 ? 99_999.5 : 12.25,
        unit: index === 0 ? "Wochenarbeitsstunde" : "m²",
        unitPrice: index === 1 ? 999_999.99 : 1234.56,
        ...(index % 3 === 0 ? { note: "Includes scaffolding, protection of floors and daily clean-up of the site" } : {}),
      })),
    },
    // Breaker fixtures: the worst content found for this block.
    breakerMaxLengths: {
      title: `Titel-${"W".repeat(74)}`,
      currency: "EUR",
      rows: Array.from({ length: 40 }, (_, index) => ({
        description: index % 2 === 0 ? "D".repeat(200) : `${"Aufmaßberechnung".repeat(11)} ${"x".repeat(8)}`,
        quantity: 100_000,
        unit: "Quadratkilometerstund".slice(0, 20),
        unitPrice: 1_000_000,
        note: index % 2 === 0 ? "N".repeat(200) : `${"https://example.com/".padEnd(90, "a")} ${"y".repeat(100)}`,
      })),
    },
    breakerUnbrokenWord90: {
      title: "A".repeat(80),
      currency: "GBP",
      rows: [
        { description: "B".repeat(90), quantity: 1, unit: "C".repeat(20), unitPrice: 1, note: "E".repeat(90) },
        { description: `${"B".repeat(90)} ${"F".repeat(90)}`, quantity: 3, unit: "set", unitPrice: 2, note: "G".repeat(200) },
      ],
    },
    breakerSingleRow: {
      currency: "USD",
      rows: [{ description: "One line only", quantity: 1, unit: "item", unitPrice: 0 }],
    },
    breakerAllOptionalEmpty: {
      currency: "GBP",
      rows: Array.from({ length: 3 }, (_, index) => ({
        description: `Plain line ${index + 1}`,
        quantity: index + 1,
        unit: "h",
        unitPrice: 45,
      })),
    },
    breakerAllOptionalFilled: {
      title: "Fixtures",
      currency: "GBP",
      rows: Array.from({ length: 5 }, (_, index) => ({
        description: `Supply and fit item ${index + 1}`,
        quantity: 2,
        unit: "item",
        unitPrice: 99.99,
        note: `Note for line ${index + 1}`,
      })),
    },
    breakerNumberEdges: {
      title: "Number edges",
      currency: "GBP",
      rows: [
        { description: "Tiny quantity, shown as 0 by the formatter", quantity: 0.0001, unit: "m", unitPrice: 1_000_000 },
        { description: "Free line", quantity: 1, unit: "item", unitPrice: 0 },
        { description: "Sub-cent price", quantity: 3, unit: "item", unitPrice: 0.001 },
        { description: "Half-cent rounding", quantity: 1.005, unit: "m", unitPrice: 100 },
        { description: "Many decimals", quantity: 1.23456789, unit: "m", unitPrice: 9.87654321 },
        { description: "Largest line", quantity: 100_000, unit: "h", unitPrice: 1_000_000 },
        { description: "Largest line again", quantity: 100_000, unit: "h", unitPrice: 1_000_000 },
      ],
    },
    breakerNonLatin: {
      title: "材料と作業 / العمل والمواد / Matériaux & façon",
      currency: "JPY",
      rows: [
        { description: "浴室の解体と廃材の撤去、床と壁のタイル張り、防水工事を含む", quantity: 2, unit: "日", unitPrice: 32_000, note: "防水工事を含む" },
        {
          description: "تركيب دش مفتوح وحوض وتواليت مع أعمال السباكة والعزل المائي الكاملة",
          quantity: 1,
          unit: "قطعة",
          unitPrice: 84_000,
          note: "يشمل العزل المائي",
        },
        { description: "Façonnage des éléments en chêne, réfection à la chaux", quantity: 12.5, unit: "m²", unitPrice: 1_500 },
      ],
    },
    breakerThreeDecimalCurrency: {
      title: "Dinar",
      currency: "KWD",
      rows: [{ description: "Fit and tile", quantity: 7.5, unit: "day", unitPrice: 123.456 }],
    },
    breakerMaxRowsFullPage: {
      title: "Just under a page, then over",
      currency: "EUR",
      rows: Array.from({ length: 40 }, (_, index) => ({
        description: `Line ${index + 1}: ${"remove, store and refit the original panelling ".repeat(3).slice(0, 140)}`,
        quantity: index + 1,
        unit: "m²",
        unitPrice: 12.5,
        ...(index % 2 === 0 ? { note: "Two coats, sanded between coats" } : {}),
      })),
    },
  },
  pdf: { splitAt: "[data-row]" },
  skeleton: { minHeight: 300 },
  Render({ data, edit }) {
    const money = (amount: number) => formatMoney(amount, data.currency)
    const total = sum(data.rows.map((item) => lineTotal(item.quantity, item.unitPrice)))
    const setRow = (index: number, patch: Partial<z.output<typeof row>>) =>
      edit?.set({ rows: data.rows.map((item, i) => (i === index ? { ...item, ...patch } : item)) })

    return (
      <section className="flex flex-col">
        {data.title || edit ? (
          <h3
            data-field="title"
            data-assemble="1"
            {...editOnly(data.title)}
            className="m-0 mb-4 break-after-avoid font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--doc-heading) text-balance wrap-anywhere"
          >
            {edit ? edit.text("title", { placeholder: "Title (optional)" }) : data.title}
          </h3>
        ) : null}

        <div data-assemble="2" className="block border-t border-(--doc-ink)">
          <div data-row className={`${columns} break-inside-avoid border-b border-(--doc-line) py-2 ${label} text-(--doc-graphite)`}>
            <span className={`${description} min-w-0`}>Description</span>
            <span className="min-w-0 text-right wrap-anywhere">Qty</span>
            <span className="min-w-0 wrap-anywhere">Unit</span>
            <span className="min-w-0 text-right wrap-anywhere">Unit price</span>
            <span className="min-w-0 text-right wrap-anywhere">Total</span>
          </div>

          {data.rows.map((item, index) => (
            <div
              key={index}
              data-row
              className={`${columns} relative break-inside-avoid items-baseline gap-y-1 border-b border-(--doc-hairline) py-3`}
            >
              <div className={`${description} flex min-w-0 flex-col gap-0.5`}>
                <span className="font-(family-name:--font-document) text-[17px] leading-[1.35] text-(--doc-ink) wrap-anywhere">
                  {edit ? (
                    <textarea
                      aria-label={`Description of line ${index + 1}`}
                      defaultValue={item.description}
                      rows={1}
                      onChange={(event) =>
                        event.currentTarget.value && setRow(index, { description: event.currentTarget.value })
                      }
                      className={`${quietInput} ${wrapping} w-full`}
                    />
                  ) : (
                    item.description
                  )}
                </span>
                {item.note || edit ? (
                  <span
                    data-field={`rows.${index}.note`}
                    {...editOnly(item.note)}
                    className="font-(family-name:--font-sans) text-[12.5px] leading-snug text-(--doc-graphite) wrap-anywhere"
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
              <span className={`${figure} text-right`}>
                {edit ? (
                  <input
                    aria-label={`Quantity of line ${index + 1}`}
                    type="number"
                    step="any"
                    defaultValue={item.quantity}
                    onChange={(event) => {
                      const value = event.currentTarget.valueAsNumber
                      if (Number.isFinite(value) && value > 0) setRow(index, { quantity: value })
                    }}
                    className={`${quietInput} w-full text-right`}
                  />
                ) : (
                  formatNumber(item.quantity)
                )}
              </span>
              <span className={`${figure} text-(--doc-graphite)`}>
                {edit ? (
                  <input
                    aria-label={`Unit of line ${index + 1}`}
                    defaultValue={item.unit}
                    maxLength={20}
                    onChange={(event) => event.currentTarget.value && setRow(index, { unit: event.currentTarget.value })}
                    className={`${quietInput} w-full`}
                  />
                ) : (
                  item.unit
                )}
              </span>
              <span className={`${figure} text-right`}>
                {edit ? (
                  <input
                    aria-label={`Unit price of line ${index + 1}`}
                    type="number"
                    step="any"
                    defaultValue={item.unitPrice}
                    onChange={(event) => {
                      const value = event.currentTarget.valueAsNumber
                      if (Number.isFinite(value) && value >= 0) setRow(index, { unitPrice: value })
                    }}
                    className={`${quietInput} w-full text-right`}
                  />
                ) : (
                  money(item.unitPrice)
                )}
              </span>
              <span className={`${figure} text-right font-medium`}>{money(lineTotal(item.quantity, item.unitPrice))}</span>
              {edit && data.rows.length > 1 ? (
                <button
                  {...overlay}
                  type="button"
                  aria-label={`Remove line ${index + 1}`}
                  onClick={() => edit.set({ rows: data.rows.filter((_, i) => i !== index) })}
                  className="absolute top-1 right-0 text-[15px] leading-none text-(--doc-faint)"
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
              onClick={() =>
                edit.set({ rows: [...data.rows, { description: "New line", quantity: 1, unit: "item", unitPrice: 0 }] })
              }
              className={`${label} block py-3 text-(--doc-accent-ink)`}
            >
              + Add a line
            </button>
          ) : null}

          <div
            data-row
            className="grid break-before-avoid break-inside-avoid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-(--doc-ink) pt-4"
          >
            <span className="font-(family-name:--font-display) text-[17px] font-semibold text-(--doc-ink) wrap-anywhere">
              Section total
            </span>
            <span className="min-w-0 text-right font-(family-name:--font-display) text-[22px] font-semibold leading-none text-(--doc-ink) tabular-nums lining-nums wrap-anywhere">
              {money(total)}
            </span>
          </div>
        </div>
      </section>
    )
  },
})
