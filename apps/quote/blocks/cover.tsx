import { defineBlock } from "@collarbone/skeleton/blocks"
import type { ReactNode } from "react"
import { z } from "zod"

import { formatDate, isoDate } from "./fields"
import { DateField, editOnly } from "./meta"

const label = "font-(family-name:--font-mono) text-[10.5px] font-medium uppercase leading-[1.3] tracking-[0.16em]"

export default defineBlock({
  type: "cover",
  title: "Cover",
  agent: {
    whenToUse:
      "The masthead that opens the quote: project title and client, plus the site address, quote number, issue date and the date the price is valid until when they are known. Exactly one, as the first block; write it as soon as the project title and the client are known.",
    avoidWhen: "A heading inside the quote (use a heading) or the totals (use totals).",
  },
  schema: z
    .object({
      title: z.string().min(1).max(120).describe("The project, for example 'Bathroom refit, first floor'."),
      client: z.string().min(1).max(120).describe("The homeowner's name(s). Never invent one."),
      siteAddress: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Where the work is done, on one line. Leave out when not given."),
      quoteNumber: z
        .string()
        .min(1)
        .max(40)
        .optional()
        .describe("The contractor's own number, for example Q-2026-0142. Leave out when not given; never invent one."),
      issueDate: isoDate.optional().describe("The date the quote is issued, YYYY-MM-DD. Leave out when not given."),
      validUntil: isoDate
        .optional()
        .describe("The last day the price holds, YYYY-MM-DD; not before the issue date. Leave out when not given."),
      contractor: z.string().min(1).max(120).optional().describe("The contractor's company name."),
      subtitle: z.string().min(1).max(240).optional().describe("One line on the job."),
    })
    .refine((cover) => !cover.issueDate || !cover.validUntil || cover.validUntil >= cover.issueDate, {
      message: "validUntil is before issueDate",
      path: ["validUntil"],
    }),
  fixtures: {
    typical: {
      title: "Bathroom refit, first floor",
      client: "Anna and Tom Whitfield",
      siteAddress: "14 Mill Lane, Bristol BS3 4QD",
      quoteNumber: "Q-2026-0142",
      issueDate: "2026-03-02",
      validUntil: "2026-04-01",
      contractor: "Harbour & Hale Building",
      subtitle: "Strip out, re-plumb, tile and fit a new walk-in shower and vanity.",
    },
    minimal: {
      title: "Bathroom refit",
      client: "Anna and Tom Whitfield",
    },
    extreme: {
      title:
        "Complete refurbishment of the Grade II listed coach house, including structural alterations and a rear extension",
      client: "Maximiliane Alexandra von Hohenzollern-Sigmaringen and Bartholomew Featherstonehaugh-Cholmondeley",
      siteAddress:
        "The Old Coach House, Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch Road, Llanfairpwllgwyngyll, Anglesey LL61 5UJ",
      quoteNumber: "Q-2026-0142-REV-C-SUPERSEDES-0139",
      issueDate: "2026-12-30",
      validUntil: "2027-01-29",
      contractor: "Harbour, Hale, Featherstonehaugh & Sons Building and Conservation Contractors Limited",
      subtitle:
        "A Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexp subtitle that keeps going long after the point, as subtitles written at midnight tend to.",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 300 },
  Render({ data, edit }) {
    const fact = (field: "client" | "siteAddress" | "quoteNumber", name: string, assemble: string) =>
      data[field] || edit ? (
      <div data-field={field} data-assemble={assemble} {...editOnly(data[field])} className="flex min-w-0 flex-col gap-1">
        <dt className={`${label} text-(--doc-graphite)`}>{name}</dt>
        <dd className="m-0 font-(family-name:--font-document) text-[18px] leading-[1.35] text-(--doc-ink) wrap-anywhere">
          {edit ? edit.text(field, { placeholder: name }) : data[field]}
        </dd>
      </div>
      ) : null
    const date = (field: "issueDate" | "validUntil", name: string, assemble: string): ReactNode =>
      data[field] || edit ? (
      <div data-field={field} data-assemble={assemble} {...editOnly(data[field])} className="flex min-w-0 flex-col gap-1">
        <dt className={`${label} text-(--doc-graphite)`}>{name}</dt>
        <dd className="m-0 font-(family-name:--font-document) text-[18px] leading-[1.35] text-(--doc-ink) wrap-anywhere">
          {edit ? (
            <DateField
              value={data[field]}
              label={name}
              format={formatDate}
              onChange={(value) => value && edit.set({ [field]: value })}
            />
          ) : (
            data[field] && formatDate(data[field])
          )}
        </dd>
      </div>
      ) : null

    return (
      <header className="flex flex-col">
        {data.contractor || edit ? (
          <p
            data-field="contractor"
            data-assemble="1"
            {...editOnly(data.contractor)}
            className={`${label} m-0 mb-5 border-b-2 border-(--doc-accent-ink) pb-3 text-(--doc-accent-ink) wrap-anywhere`}
          >
            {edit ? edit.text("contractor", { placeholder: "Your company" }) : data.contractor}
          </p>
        ) : null}
        <p className={`${label} m-0 mb-3 text-(--doc-graphite)`} data-assemble="1">
          Quotation
        </p>
        <h1
          data-field="title"
          data-assemble="2"
          className="m-0 font-(family-name:--font-display) text-[40px] font-semibold leading-[1.08] text-(--doc-heading) text-balance wrap-anywhere @max-[560px]/doc:text-[30px]"
        >
          {edit ? edit.text("title", { placeholder: "Project title" }) : data.title}
        </h1>
        {data.subtitle || edit ? (
          <p
            data-field="subtitle"
            data-assemble="3"
            {...editOnly(data.subtitle)}
            className="m-0 mt-3 font-(family-name:--font-document) text-[20px] italic leading-[1.4] text-(--doc-graphite) wrap-anywhere"
          >
            {edit ? edit.text("subtitle", { placeholder: "One line on the job (optional)" }) : data.subtitle}
          </p>
        ) : null}
        <dl className="m-0 mt-8 grid grid-cols-2 gap-x-8 gap-y-5 border-t border-(--doc-ink) pt-5 @max-[560px]/doc:grid-cols-1">
          {fact("client", "Prepared for", "4")}
          {fact("siteAddress", "Site", "4")}
          {fact("quoteNumber", "Quote number", "5")}
          {date("issueDate", "Date", "5")}
          {date("validUntil", "Valid until", "6")}
        </dl>
      </header>
    )
  },
})
