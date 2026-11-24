import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { currencyCode, formatMoney, percentOf, subtotalOf, sum } from "./fields"
import { editOnly } from "./meta"

const quietInput =
  "border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"
const amount =
  "min-w-0 text-right font-(family-name:--font-sans) text-[16px] text-(--doc-ink) tabular-nums lining-nums wrap-anywhere"

export default defineBlock({
  type: "totals",
  title: "Totals",
  agent: {
    whenToUse:
      "The money summary: subtotal, VAT, total and the deposit due on acceptance. The subtotal is added up from every lineItems and materialsTable block in the document, and the VAT, total and deposit are worked out for you, so you only give the currency, the VAT rate and the deposit percentage. Exactly one, after the schedule.",
    avoidWhen: "Priced rows (use lineItems) or payment terms and signature (use terms).",
  },
  schema: z.object({
    currency: currencyCode,
    vatRate: z.number().min(0).max(100).describe("VAT as a percentage, for example 20. Use 0 when no VAT is charged."),
    depositPercent: z
      .number()
      .min(1)
      .max(100)
      .optional()
      .describe("Percentage of the total due when the client accepts. Leave out when the contractor asked for none."),
    note: z.string().min(1).max(300).optional().describe("One short line, for example 'Prices exclude skip hire.'"),
  }),
  // The priced blocks the totals read in the contract tests: the typical Labour table (3406.25), one very large row
  // and a materials table.
  fixtureDoc: [
    {
      type: "lineItems",
      data: {
        title: "Labour",
        currency: "GBP",
        rows: [
          { description: "Strip out existing bathroom and remove waste", quantity: 2, unit: "day", unitPrice: 320 },
          { description: "Re-plumb supply and waste", quantity: 14, unit: "h", unitPrice: 55 },
          { description: "Wall and floor tiling", quantity: 18.5, unit: "m²", unitPrice: 62.5 },
          { description: "Fit walk-in shower, vanity and toilet", quantity: 1, unit: "item", unitPrice: 840 },
        ],
      },
    },
    {
      type: "lineItems",
      data: {
        currency: "GBP",
        rows: [{ description: "Structural steelwork", quantity: 99_999.5, unit: "item", unitPrice: 999_999.99 }],
      },
    },
    {
      type: "materialsTable",
      data: {
        title: "Materials",
        currency: "GBP",
        lines: [
          { description: "Porcelain wall and floor tile, 600 x 300", code: "Topps Tiles TT-6030", quantity: 18.5, unit: "m²", unitPrice: 34.9 },
          { description: "Flexible tile adhesive, 20 kg", quantity: 6, unit: "bag", unitPrice: 21.5 },
          { description: "Shower tray, 1200 x 800", quantity: 1, unit: "item", unitPrice: 240 },
        ],
      },
    },
  ],
  fixtures: {
    typical: { currency: "GBP", vatRate: 20, depositPercent: 30, note: "Prices are fixed for the work listed." },
    minimal: { currency: "EUR", vatRate: 0 },
    extreme: {
      currency: "CHF",
      vatRate: 100,
      depositPercent: 100,
      note: "Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexp prices exclude scaffolding hire, skip hire, planning fees, party wall surveys and any hidden services found once the floors come up.",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 220 },
  Render({ data, edit, doc }) {
    const money = (value: number) => formatMoney(value, data.currency)
    const subtotal = subtotalOf(doc?.blocks)
    const vat = percentOf(subtotal, data.vatRate)
    const total = sum([subtotal, vat])
    const deposit = data.depositPercent === undefined ? undefined : percentOf(total, data.depositPercent)
    const percentInput = (field: "vatRate" | "depositPercent", min: number, name: string, value: number | undefined) => (
      <input
        aria-label={name}
        type="number"
        step="any"
        defaultValue={value}
        onChange={(event) => {
          const next = event.currentTarget.valueAsNumber
          if (field === "depositPercent" && event.currentTarget.value === "") edit?.set({ depositPercent: undefined })
          else if (Number.isFinite(next) && next >= min && next <= 100) edit?.set({ [field]: next })
        }}
        className={`${quietInput} w-[5ch] text-right`}
      />
    )

    return (
      <section className="flex flex-col">
        <dl data-assemble="1" className="m-0 ml-auto flex w-full max-w-[420px] flex-col @max-[560px]/doc:max-w-none">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-b border-(--doc-hairline) py-2.5">
            <dt className="m-0 font-(family-name:--font-sans) text-[14.5px] text-(--doc-graphite)">Subtotal</dt>
            <dd className={`${amount} m-0`}>
              {money(subtotal)}
            </dd>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-b border-(--doc-hairline) py-2.5">
            <dt className="m-0 font-(family-name:--font-sans) text-[14.5px] text-(--doc-graphite) wrap-anywhere">
              VAT at {edit ? percentInput("vatRate", 0, "VAT rate in percent", data.vatRate) : data.vatRate}%
            </dt>
            <dd className={`${amount} m-0`}>{money(vat)}</dd>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-(--doc-ink) py-3.5">
            <dt className="m-0 font-(family-name:--font-display) text-[19px] font-semibold text-(--doc-ink)">Total</dt>
            <dd className="m-0 min-w-0 text-right font-(family-name:--font-display) text-[28px] font-semibold leading-none text-(--doc-ink) tabular-nums lining-nums wrap-anywhere">
              {money(total)}
            </dd>
          </div>
          {data.depositPercent !== undefined || edit ? (
            <div
              data-field="depositPercent"
              data-assemble="2"
              {...editOnly(data.depositPercent)}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-y-2 border-(--doc-accent-ink) bg-(--doc-wash) px-3 py-3"
            >
              <dt className="m-0 font-(family-name:--font-sans) text-[14.5px] font-medium text-(--doc-ink) wrap-anywhere">
                Deposit due on acceptance (
                {edit ? percentInput("depositPercent", 1, "Deposit in percent of the total", data.depositPercent) : data.depositPercent}
                %)
              </dt>
              <dd className={`${amount} m-0 font-semibold`}>{deposit === undefined ? null : money(deposit)}</dd>
            </div>
          ) : null}
        </dl>
        {data.note || edit ? (
          <p
            data-field="note"
            data-assemble="3"
            {...editOnly(data.note)}
            className="m-0 mt-4 ml-auto w-full max-w-[420px] text-right font-(family-name:--font-sans) text-[12.5px] leading-snug text-(--doc-graphite) wrap-anywhere @max-[560px]/doc:max-w-none"
          >
            {edit ? edit.text("note", { placeholder: "A short note on the prices (optional)" }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
