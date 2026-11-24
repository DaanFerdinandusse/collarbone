import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { currencyCode, formatMoney, formatNumber, lineTotal, sum } from "./fields"
import { editOnly, overlay } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
// Text areas sized to their content, so a long line wraps in the editor as it does when read.
const wrapping = "block resize-none [field-sizing:content]"
const quietInput =
  "min-w-0 border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"
// One grid for the header and every line. Narrow: the description takes its own line above the four figures.
const columns =
  "grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_7rem_7.5rem] gap-x-4 @max-[560px]/doc:grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,4fr)_minmax(0,4fr)] @max-[560px]/doc:gap-x-2"
const description = "@max-[560px]/doc:col-span-4"
const figure =
  "min-w-0 font-(family-name:--font-sans) text-[14.5px] text-(--doc-ink) tabular-nums lining-nums wrap-anywhere"
const lineClass = `${columns} relative break-inside-avoid items-baseline gap-y-1 border-b border-(--doc-hairline) py-3`

const line = z.object({
  description: z.string().min(1).max(200).describe("The material, for example 'Porcelain wall tile 600 x 300'."),
  code: z.string().min(1).max(80).optional().describe("Product code or supplier, only when it is given."),
  quantity: z.number().positive().max(100_000).describe("How many units; decimals allowed (18.5 m²)."),
  unit: z.string().min(1).max(20).describe("The unit: m², m, bag, item, set."),
  unitPrice: z.number().min(0).max(1_000_000).describe("Price of one unit, before VAT, in the block's currency."),
})

type Line = z.output<typeof line>

export default defineBlock({
  type: "materialsTable",
  title: "Materials",
  agent: {
    whenToUse:
      "The materials the job needs bought: one line per product with quantity, unit and unit price. Line totals and the table total are added up for you. At most one per quote.",
    avoidWhen:
      "Labour or other priced work (use lineItems), or the subtotal, VAT or deposit (use totals).",
  },
  schema: z.object({
    title: z.string().min(1).max(80).optional().describe("What the table covers, for example 'Materials'."),
    currency: currencyCode,
    lines: z.array(line).min(1).max(40),
  }),
  fixtures: {
    typical: {
      title: "Materials",
      currency: "GBP",
      lines: [
        { description: "Porcelain wall and floor tile, 600 x 300", code: "Topps Tiles TT-6030", quantity: 18.5, unit: "m²", unitPrice: 34.9 },
        { description: "Flexible tile adhesive, 20 kg", quantity: 6, unit: "bag", unitPrice: 21.5 },
        { description: "Tanking and waterproofing kit", code: "Mapei Mapelastic", quantity: 1, unit: "set", unitPrice: 185 },
        { description: "Shower tray, 1200 x 800", quantity: 1, unit: "item", unitPrice: 240 },
        { description: "15 mm copper pipework and fittings", quantity: 12, unit: "m", unitPrice: 9.75 },
      ],
    },
    minimal: { currency: "EUR", lines: [{ description: "Loft hatch with ladder", quantity: 1, unit: "item", unitPrice: 180 }] },
    extreme: {
      title: "Materials for the complete refurbishment, all trades, all floors, delivered",
      currency: "CHF",
      lines: Array.from({ length: 40 }, (_, index): Line => {
        if (index === 0) {
          return {
            description: "Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexp",
            code: "SUPPLIER-REF-0123456789-0123456789-0123456789-0123456789-0123456789-ABCDEFGHIJKL",
            quantity: 12.25,
            unit: "Wochenarbeitsstunde",
            unitPrice: 1234.56,
          }
        }
        if (index === 1) {
          return {
            description: "Largest line: bulk lime plaster, delivered to site in 25 kg sacks on pallets",
            code: "Bulk order, 3 pallets",
            quantity: 100_000,
            unit: "sack",
            unitPrice: 1_000_000,
          }
        }
        return {
          description: `Line ${index + 1}: reclaimed oak panelling for the east hall, lime plaster, nails and fixings`,
          code: `Supplier ${index + 1}, ref ${"R".repeat(20)}`,
          quantity: 12.25,
          unit: "m²-per-pallet-set".slice(0, 20),
          unitPrice: 1234.56,
        }
      }),
    },
    breakerLongestStrings: {
      title: "T".repeat(80),
      currency: "GBP",
      lines: [
        { description: "D".repeat(200), code: "C".repeat(80), quantity: 99_999.999, unit: "U".repeat(20), unitPrice: 999_999.99 },
        { description: `${"x".repeat(90)} ${"y".repeat(90)}`, code: "z".repeat(80), quantity: 1, unit: "m".repeat(20), unitPrice: 0 },
      ],
    },
    breakerUnbrokenWords: {
      title: "Donaudampfschifffahrtsgesellschaftskapitänsmützenfabrik",
      currency: "EUR",
      lines: [
        {
          description: "https://www.example-supplier.co.uk/products/porcelain-tiles/600x300/matt-anthracite?ref=0123456789",
          code: "https://www.example-supplier.co.uk/p/0123456789-0123456789-0123456789-01",
          quantity: 3,
          unit: "Quadratmeterpackung",
          unitPrice: 12.5,
        },
      ],
    },
    breakerMaxRowsNoOptionals: {
      currency: "USD",
      lines: Array.from({ length: 40 }, (_, index): Line => ({
        description: `Item ${index + 1}`,
        quantity: 1,
        unit: "item",
        unitPrice: index,
      })),
    },
    breakerMaxRowsAllFilled: {
      title: "Everything filled in",
      currency: "GBP",
      lines: Array.from({ length: 40 }, (_, index): Line => ({
        description: `Line ${index + 1}: ${"long description text ".repeat(9)}`.slice(0, 200),
        code: `Code ${index + 1} ${"K".repeat(70)}`.slice(0, 80),
        quantity: index + 0.123456789,
        unit: "m²",
        unitPrice: index * 1111.11111,
      })),
    },
    breakerSingleLine: {
      title: "One",
      currency: "GBP",
      lines: [{ description: "Single item", code: "ONE", quantity: 1, unit: "item", unitPrice: 1 }],
    },
    breakerNumberEdges: {
      currency: "JPY",
      lines: [
        { description: "Free sample", quantity: 0.001, unit: "item", unitPrice: 0 },
        { description: "Many decimals", quantity: 0.3333333333, unit: "m", unitPrice: 0.1 + 0.2 },
        { description: "Huge total", quantity: 100_000, unit: "item", unitPrice: 1_000_000 },
        { description: "Huge total again", quantity: 100_000, unit: "item", unitPrice: 1_000_000 },
      ],
    },
    breakerNonLatin: {
      title: "材料 · Matériaux · مواد البناء",
      currency: "EUR",
      lines: [
        { description: "磁器タイル 600 × 300 マットアンスラサイト、防水仕上げ、屋内外兼用の高耐久タイプ", code: "供应商编号 東京-0001", quantity: 12, unit: "平方米", unitPrice: 38 },
        { description: "بلاط البورسلين للأرضيات والجدران، مقاوم للماء، مقاس ٦٠٠ × ٣٠٠ ملم", code: "رمز المنتج ٠٠٧", quantity: 4, unit: "كيس", unitPrice: 21.5 },
        { description: "Façade en pierre naturelle, très épaisse — Crème brûlée à l'ancienne", code: "Zoë Müller & Søn", quantity: 2, unit: "pièce", unitPrice: 99.99 },
      ],
    },
    breakerNearPageHeight: {
      title: "Just under a page of materials",
      currency: "GBP",
      lines: Array.from({ length: 14 }, (_, index): Line => ({
        description: `Line ${index + 1}: ${"wrapped description for a tall row, ".repeat(5)}`.slice(0, 200),
        code: `Supplier ${index + 1} ${"S".repeat(60)}`,
        quantity: index + 1,
        unit: "pallet",
        unitPrice: 250.5,
      })),
    },
  },
  pdf: { splitAt: "[data-row]" },
  skeleton: { minHeight: 300 },
  Render({ data, edit }) {
    const money = (amount: number) => formatMoney(amount, data.currency)
    const total = sum(data.lines.map((item) => lineTotal(item.quantity, item.unitPrice)))
    const setLine = (index: number, patch: Partial<Line>) =>
      edit?.set({ lines: data.lines.map((item, i) => (i === index ? { ...item, ...patch } : item)) })

    const lastIndex = data.lines.length - 1

    const renderLine = (item: Line, index: number) => (
      <div key={index} data-row className={lineClass}>
        <div className={`${description} flex min-w-0 flex-col gap-0.5`}>
          <span className="font-(family-name:--font-document) text-[17px] leading-[1.35] text-(--doc-ink) wrap-anywhere">
            {edit ? (
              <textarea
                aria-label={`Description of line ${index + 1}`}
                defaultValue={item.description}
                rows={1}
                onChange={(event) =>
                  event.currentTarget.value && setLine(index, { description: event.currentTarget.value })
                }
                className={`${quietInput} ${wrapping} w-full`}
              />
            ) : (
              item.description
            )}
          </span>
          {item.code || edit ? (
            <span
              data-field={`lines.${index}.code`}
              {...editOnly(item.code)}
              className="font-(family-name:--font-mono) text-[11.5px] leading-snug text-(--doc-graphite) wrap-anywhere"
            >
              {edit ? (
                <textarea
                  aria-label={`Product code or supplier of line ${index + 1}`}
                  defaultValue={item.code}
                  placeholder="Product code or supplier"
                  rows={1}
                  onChange={(event) => setLine(index, { code: event.currentTarget.value || undefined })}
                  className={`${quietInput} ${wrapping} w-full`}
                />
              ) : (
                item.code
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
                if (Number.isFinite(value) && value > 0) setLine(index, { quantity: value })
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
              onChange={(event) => event.currentTarget.value && setLine(index, { unit: event.currentTarget.value })}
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
                if (Number.isFinite(value) && value >= 0) setLine(index, { unitPrice: value })
              }}
              className={`${quietInput} w-full text-right`}
            />
          ) : (
            money(item.unitPrice)
          )}
        </span>
        <span className={`${figure} text-right font-medium`}>{money(lineTotal(item.quantity, item.unitPrice))}</span>
        {edit && data.lines.length > 1 ? (
          <button
            {...overlay}
            type="button"
            aria-label={`Remove line ${index + 1}`}
            onClick={() => edit.set({ lines: data.lines.filter((_, i) => i !== index) })}
            className="absolute top-1 right-0 text-[15px] leading-none text-(--doc-faint)"
          >
            ×
          </button>
        ) : null}
      </div>
    )

    return (
      <section className="flex flex-col">
        {data.title || edit ? (
          <h3
            data-field="title"
            data-assemble="1"
            {...editOnly(data.title)}
            className="m-0 mb-4 break-after-avoid font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--doc-heading) text-balance wrap-anywhere"
          >
            {edit ? edit.text("title", { placeholder: "Name this table" }) : data.title}
          </h3>
        ) : null}

        <div data-assemble="2" className="relative block border-t border-(--doc-ink)">
          <div data-row className={`${columns} break-inside-avoid border-b border-(--doc-line) py-2 ${label} text-(--doc-graphite)`}>
            <span className={`${description} min-w-0`}>Description</span>
            <span className="min-w-0 text-right wrap-anywhere">Qty</span>
            <span className="min-w-0 wrap-anywhere">Unit</span>
            <span className="min-w-0 text-right wrap-anywhere">Unit price</span>
            <span className="min-w-0 text-right wrap-anywhere">Total</span>
          </div>

          {data.lines.slice(0, lastIndex).map(renderLine)}

          {/* The last line and the total row stay together, so the total never opens a page. */}
          <div className="break-inside-avoid">
            {renderLine(data.lines[lastIndex], lastIndex)}
            <div
              data-row
              className="grid break-inside-avoid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-(--doc-ink) pt-4"
            >
              <span className="font-(family-name:--font-display) text-[17px] font-semibold text-(--doc-ink) wrap-anywhere">
                Materials total
              </span>
              <span className="min-w-0 text-right font-(family-name:--font-display) text-[22px] font-semibold leading-none text-(--doc-ink) tabular-nums lining-nums wrap-anywhere">
                {money(total)}
              </span>
            </div>
          </div>

          {edit && data.lines.length < 40 ? (
            <button
              {...overlay}
              type="button"
              onClick={() =>
                edit.set({
                  lines: [...data.lines, { description: "New line", quantity: 1, unit: "item", unitPrice: 0 }],
                })
              }
              className={`${label} absolute top-0 right-0 text-(--doc-accent-ink)`}
            >
              + Add a line
            </button>
          ) : null}
        </div>
      </section>
    )
  },
})
