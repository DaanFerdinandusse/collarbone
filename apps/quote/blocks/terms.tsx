import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { editOnly } from "./meta"

const label = "font-(family-name:--font-mono) text-[10.5px] font-medium uppercase leading-[1.3] tracking-[0.14em]"

export default defineBlock({
  type: "terms",
  title: "Terms and acceptance",
  agent: {
    whenToUse:
      "The payment terms and the place where the client signs to accept the quote. Exactly one, as the last block.",
    avoidWhen: "The deposit amount (use totals) or the scope of work (write paragraphs).",
  },
  schema: z.object({
    paymentTerms: z
      .string()
      .min(1)
      .max(1200)
      .describe("When and how payment falls due: deposit, stage payments, final payment, late payment. Plain sentences."),
    clientName: z.string().min(1).max(120).optional().describe("Printed under the client's signature line."),
    contractorName: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe("Printed under the contractor's signature line; when set, the contractor signs too."),
  }),
  fixtures: {
    typical: {
      paymentTerms:
        "A deposit of 30% is due when you accept this quote. A stage payment of 40% is due when the tiling is finished. The balance is due within 7 days of completion. Late payments carry interest at 4% above the Bank of England base rate.",
      clientName: "Anna and Tom Whitfield",
      contractorName: "Harbour & Hale Building",
    },
    minimal: { paymentTerms: "Payment in full within 14 days of completion." },
    extreme: {
      paymentTerms: `Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexp ${"Payment falls due in stages: a deposit on acceptance, a stage payment when each trade finishes and the balance seven days after practical completion. ".repeat(7)}`.slice(
        0,
        1200,
      ),
      clientName: "Maximiliane Alexandra von Hohenzollern-Sigmaringen and Bartholomew Featherstonehaugh-Cholmondeley",
      contractorName: "Harbour, Hale, Featherstonehaugh & Sons Building and Conservation Contractors Limited",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 300 },
  Render({ data, edit }) {
    const line = (name: string, printed: string | undefined, field: "clientName" | "contractorName") => (
      <div className="flex min-w-0 flex-col gap-2">
        <div className="h-14 border-b border-(--doc-ink)" aria-hidden />
        <p className={`${label} m-0 text-(--doc-graphite)`}>{name} signature</p>
        {printed || edit ? (
          <p
            data-field={field}
            {...editOnly(printed)}
            className="m-0 font-(family-name:--font-document) text-[16px] leading-[1.35] text-(--doc-ink) wrap-anywhere"
          >
            {edit ? edit.text(field, { placeholder: `${name} name (optional)` }) : printed}
          </p>
        ) : null}
        <div className="mt-3 h-10 border-b border-(--doc-ink)" aria-hidden />
        <p className={`${label} m-0 text-(--doc-graphite)`}>Date</p>
      </div>
    )

    return (
      <section className="flex flex-col gap-8">
        <div data-assemble="1" className="flex flex-col gap-2">
          <h3 className="m-0 break-after-avoid font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--doc-heading)">
            Payment terms
          </h3>
          <p className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.55] whitespace-pre-line text-(--doc-body) wrap-anywhere">
            {edit ? edit.text("paymentTerms", { placeholder: "Payment terms", multiline: true }) : data.paymentTerms}
          </p>
        </div>
        <div data-assemble="2" className="flex flex-col gap-5 border-t border-(--doc-ink) pt-5">
          <h3 className="m-0 break-after-avoid font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--doc-heading)">
            Acceptance
          </h3>
          <p className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.55] text-(--doc-body)">
            By signing below I accept this quote and the payment terms above, and ask for the work to go ahead.
          </p>
          <div
            data-assemble="3"
            className={`grid gap-x-10 gap-y-8 @max-[560px]/doc:grid-cols-1 ${data.contractorName || edit ? "grid-cols-2" : "grid-cols-1"}`}
          >
            {line("Client", data.clientName, "clientName")}
            {data.contractorName || edit ? line("Contractor", data.contractorName, "contractorName") : null}
          </div>
        </div>
      </section>
    )
  },
})
