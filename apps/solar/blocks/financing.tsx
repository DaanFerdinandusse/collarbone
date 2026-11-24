import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { costOf, loanMonthly } from "./derive"
import { currencyCode, editOnly, formatMoney, formatNumber, labelClass } from "./fields"
import { NumberInput, SelectInput, TextInput } from "./parts"

const KINDS = ["cash", "loan", "lease"] as const
type Kind = (typeof KINDS)[number]
const kindLabel = (kind: Kind): string => kind.charAt(0).toUpperCase() + kind.slice(1)

const option = z.object({
  kind: z.enum(KINDS),
  upfront: z
    .number()
    .int()
    .min(0)
    .max(10000000)
    .optional()
    .describe("What is paid at the start of a loan or lease (a down payment). Leave out for cash: its price is the payback block's cost."),
  monthly: z
    .number()
    .int()
    .min(1)
    .max(100000)
    .optional()
    .describe("The monthly amount of a lease, as the lessor quotes it. Leave out for cash and for a loan: a loan's amount is worked out from the cost, the term and the rate."),
  termYears: z.number().int().min(1).max(40).optional().describe("The length of the loan or lease in years. A loan needs it."),
  ratePercent: z.number().min(0).max(30).optional().describe("The yearly interest rate of a loan, in percent; leave out when you were not given one (0 %)."),
  note: z.string().min(1).max(160).optional().describe("One short line, for example who owns the system at the end."),
})
type Option = z.output<typeof option>

export default defineBlock({
  type: "financing",
  title: "Financing",
  agent: {
    whenToUse:
      "One to three ways to pay (cash, loan, lease) side by side, each with the monthly amount. Never write the cost of cash or the monthly amount of a loan: the cost comes from the payback block and the loan's monthly amount is worked out from it, the term and the rate.",
    avoidWhen: "The payback curve (use payback).",
  },
  schema: z.object({
    currency: currencyCode,
    options: z.array(option).min(1).max(3),
    title: z.string().min(1).max(80).optional().describe("A heading; leave out for 'Ways to pay'."),
    note: z.string().min(1).max(300).optional().describe("One sentence on the conditions."),
  }),
  fixtures: {
    typical: {
      currency: "EUR",
      options: [
        { kind: "cash", note: "You own the system from day one." },
        { kind: "loan", upfront: 0, termYears: 10, ratePercent: 4.9, note: "You own the system; the loan is paid off in 10 years." },
        { kind: "lease", upfront: 500, monthly: 119, termYears: 15 },
      ],
    },
    minimal: { currency: "EUR", options: [{ kind: "cash" }] },
    extreme: {
      title: "Three ways to pay for the whole installation on the main house and the barn",
      currency: "CHF",
      options: [
        { kind: "cash", note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer-1234567890" },
        { kind: "loan", upfront: 9999999, termYears: 39, ratePercent: 29.9, note: "A very long conditions sentence that goes on and on, to see how a narrow column wraps it onto many lines." },
        { kind: "lease", upfront: 1, monthly: 1, termYears: 1, ratePercent: 0, note: "Short." },
      ],
      note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer, then a long sentence on the conditions.",
    },
  },
  // The payback block whose cost the cash price and the loan are worked out from.
  fixtureDoc: [{ type: "payback", data: { currency: "EUR", cost: 14800, pricePerKwh: 0.28 } }],
  pdf: { keepTogether: true },
  skeleton: { minHeight: 300 },
  Render({ data, edit, doc }) {
    const cost = costOf(doc)
    // What is shown per option: cash costs what payback says; a loan's monthly amount follows from the cost less the
    // down payment, the term and the rate; a lease's amounts are the lessor's.
    const amounts = (entry: Option): { upfront?: number; monthly?: number } => {
      if (entry.kind === "cash") return { upfront: cost }
      if (entry.kind === "loan")
        return {
          upfront: entry.upfront,
          monthly: cost !== undefined && entry.termYears !== undefined ? loanMonthly(Math.max(0, cost - (entry.upfront ?? 0)), entry.termYears, entry.ratePercent) : undefined,
        }
      return { upfront: entry.upfront, monthly: entry.monthly }
    }
    const setOption = (index: number, patch: Partial<Option>) =>
      edit?.set({ options: data.options.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) })
    const num = (index: number, key: "upfront" | "termYears" | "ratePercent" | "monthly", label: string, integer = true) => (
      <NumberInput
        label={label}
        integer={integer}
        value={data.options[index]?.[key]}
        onValue={(value) => setOption(index, { [key]: value })}
        className="w-[9ch] text-right"
      />
    )

    return (
      <section className="flex flex-col gap-5">
        <h2 data-assemble="1" className="m-0 font-(family-name:--font-display) text-[26px] font-semibold leading-[1.15] wrap-anywhere">
          {data.title || edit ? (
            <span data-field="title" {...editOnly(data.title)}>
              {edit ? edit.text("title", { placeholder: "Heading (optional)" }) : data.title}
            </span>
          ) : (
            "Ways to pay"
          )}
        </h2>
        <ul data-assemble="2" className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-4 p-0">
          {data.options.map((entry, index) => (
            <li key={index} className="flex min-w-0 flex-col gap-3 rounded-[11px] border border-(--color-border) bg-(--color-card) px-5 py-5">
              <p className={`${labelClass} m-0 text-(--color-accent-ink)`}>
                {edit ? (
                  <SelectInput<Kind> label="Way to pay" value={entry.kind} options={KINDS} format={kindLabel} onValue={(kind) => setOption(index, { kind })} />
                ) : (
                  kindLabel(entry.kind)
                )}
              </p>
              {amounts(entry).monthly !== undefined || (edit && entry.kind === "lease") ? (
                <p {...(entry.kind === "lease" ? { "data-field": `options.${index}.monthly`, ...editOnly(entry.monthly) } : {})} className="m-0 flex min-w-0 flex-col gap-1">
                  <span className="font-(family-name:--font-display) text-[32px] font-semibold leading-none tabular-nums wrap-anywhere">
                    {edit && entry.kind === "lease" ? num(index, "monthly", "Monthly amount") : formatMoney(amounts(entry).monthly ?? 0, data.currency)}
                  </span>
                  <span className={`${labelClass} text-(--color-muted-foreground)`}>per month</span>
                </p>
              ) : null}
              <dl className="m-0 flex flex-col gap-1 font-(family-name:--font-sans) text-[14px]">
                {amounts(entry).upfront !== undefined || (edit && entry.kind !== "cash") ? (
                  <div {...(entry.kind !== "cash" ? { "data-field": `options.${index}.upfront`, ...editOnly(entry.upfront) } : {})} className="flex min-w-0 justify-between gap-3 border-t border-(--color-hairline) pt-2">
                    <dt className="text-(--color-muted-foreground)">{entry.kind === "cash" ? "Price" : "Upfront"}</dt>
                    <dd className="m-0 min-w-0 text-right tabular-nums wrap-anywhere">
                      {edit && entry.kind !== "cash" ? num(index, "upfront", "Upfront amount") : formatMoney(amounts(entry).upfront ?? 0, data.currency)}
                    </dd>
                  </div>
                ) : null}
                {entry.termYears !== undefined || edit ? (
                  <div data-field={`options.${index}.termYears`} {...editOnly(entry.termYears)} className="flex min-w-0 justify-between gap-3 border-t border-(--color-hairline) pt-2">
                    <dt className="text-(--color-muted-foreground)">Term</dt>
                    <dd className="m-0 min-w-0 text-right tabular-nums wrap-anywhere">
                      {edit ? <>{num(index, "termYears", "Term in years")} years</> : `${formatNumber(entry.termYears ?? 0)} years`}
                    </dd>
                  </div>
                ) : null}
                {entry.ratePercent !== undefined || edit ? (
                  <div data-field={`options.${index}.ratePercent`} {...editOnly(entry.ratePercent)} className="flex min-w-0 justify-between gap-3 border-t border-(--color-hairline) pt-2">
                    <dt className="text-(--color-muted-foreground)">Interest</dt>
                    <dd className="m-0 min-w-0 text-right tabular-nums wrap-anywhere">
                      {edit ? <>{num(index, "ratePercent", "Interest rate in percent", false)} %</> : `${formatNumber(entry.ratePercent ?? 0, Number.isInteger(entry.ratePercent) ? 0 : 1)}%`}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {entry.note || edit ? (
                <p data-field={`options.${index}.note`} {...editOnly(entry.note)} className="m-0 font-(family-name:--font-sans) text-[14px] leading-[1.45] text-(--color-muted-foreground) wrap-anywhere">
                  {edit ? <TextInput label="Note" value={entry.note} onValue={(note) => setOption(index, { note: note || undefined })} /> : entry.note}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        {data.note || edit ? (
          <p data-assemble="3" data-field="note" {...editOnly(data.note)} className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.5] wrap-anywhere">
            {edit ? edit.text("note", { placeholder: "The conditions (optional)", multiline: true }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
