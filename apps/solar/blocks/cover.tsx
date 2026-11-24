import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { editOnly, formatDate, formatNumber, isoDate, labelClass } from "./fields"
import { NumberInput } from "./parts"

export default defineBlock({
  type: "cover",
  title: "Cover",
  agent: {
    whenToUse:
      "The masthead of the proposal, exactly one, first: the homeowner, the address of the roof, the proposal date and the system size in kW (panels x panel watts / 1000).",
    avoidWhen: "Any later section, or a second cover.",
  },
  schema: z.object({
    homeowner: z.string().min(1).max(120).describe("Who the proposal is for, for example 'Maria and Jan de Vries'."),
    address: z.string().min(1).max(200).describe("The address of the property with the roof."),
    date: isoDate.describe("The proposal date as YYYY-MM-DD."),
    systemKw: z
      .number()
      .min(0.1)
      .max(1000)
      .describe("The system size in kW: panel count times panel watts divided by 1000, for example 8.4."),
    title: z.string().min(1).max(80).optional().describe("The document title; leave out for 'Solar proposal'."),
    installer: z.string().min(1).max(120).optional().describe("The installer's company name."),
  }),
  fixtures: {
    typical: {
      homeowner: "Maria and Jan de Vries",
      address: "Zonnelaan 14, 3512 AB Utrecht",
      date: "2027-03-16",
      systemKw: 8.4,
      installer: "Amberlight Solar",
    },
    minimal: { homeowner: "J. Smith", address: "1 Oak Road", date: "2027-01-05", systemKw: 3 },
    extreme: {
      title: "A complete rooftop solar and battery proposal for the whole family estate",
      homeowner: "Dr. Maximiliaan-Alexander van der Westhuizen-Oosterhout en mevrouw Wilhelmina-Johanna",
      address:
        "Burgemeester-Rijnderslaan-Zuidwestelijke-Industriepark-Noord 1234-B, Unit 56, 1234 AB Wijk bij Duurstede, Nederland",
      date: "2027-12-31",
      systemKw: 999.9,
      installer: "Zonnepanelen-Installatiebedrijf-Westhuizen-Oosterhout-en-Zonen B.V. Utrecht",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 240 },
  Render({ data, edit }) {
    return (
      <header className="flex flex-col gap-6 border-b-2 border-(--color-accent) pb-8 pt-4">
        {data.installer || edit ? (
          <p data-assemble="1" data-field="installer" {...editOnly(data.installer)} className={`${labelClass} m-0 text-(--color-accent-ink) wrap-anywhere`}>
            {edit ? edit.text("installer", { placeholder: "Installer (optional)" }) : data.installer}
          </p>
        ) : null}
        <h1
          data-assemble="2"
          className="m-0 font-(family-name:--font-display) text-[42px] font-semibold leading-[1.08] tracking-[-0.01em] text-(--color-foreground) wrap-anywhere @max-[560px]/doc:text-[32px]"
        >
          {data.title || edit ? (
            <span data-field="title" {...editOnly(data.title)}>
              {edit ? edit.text("title", { placeholder: "Title (optional)" }) : data.title}
            </span>
          ) : (
            "Solar proposal"
          )}
        </h1>
        <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-x-8 gap-y-5">
          <div data-assemble="3" className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>Prepared for</dt>
            <dd className="m-0 mt-1 font-(family-name:--font-display) text-[22px] leading-[1.25] wrap-anywhere">
              {edit ? edit.text("homeowner", { placeholder: "Homeowner" }) : data.homeowner}
            </dd>
          </div>
          <div data-assemble="4" className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>Property</dt>
            <dd className="m-0 mt-1 font-(family-name:--font-sans) text-[16px] leading-[1.45] wrap-anywhere">
              {edit ? edit.text("address", { placeholder: "Address", multiline: true }) : data.address}
            </dd>
          </div>
          <div data-assemble="5" className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>Proposal date</dt>
            <dd className="m-0 mt-1 font-(family-name:--font-sans) text-[16px] wrap-anywhere">
              {edit ? (
                <input
                  aria-label="Proposal date"
                  type="date"
                  defaultValue={data.date}
                  onChange={(event) => event.currentTarget.value && edit.set({ date: event.currentTarget.value })}
                  className="border-0 bg-transparent p-0 text-inherit [font:inherit]"
                />
              ) : (
                formatDate(data.date)
              )}
            </dd>
          </div>
          <div data-assemble="6" className="min-w-0">
            <dt className={`${labelClass} text-(--color-muted-foreground)`}>System size</dt>
            <dd className="m-0 mt-1 font-(family-name:--font-display) text-[30px] font-semibold leading-none tabular-nums text-(--color-accent-ink) wrap-anywhere">
              {edit ? (
                <>
                  <NumberInput
                    label="System size in kW"
                    integer={false}
                    value={data.systemKw}
                    onValue={(value) => value !== undefined && value > 0 && edit.set({ systemKw: value })}
                    className="w-[7ch] font-semibold"
                  />{" "}
                  kW
                </>
              ) : (
                `${formatNumber(data.systemKw, Number.isInteger(data.systemKw) ? 0 : 1)} kW`
              )}
            </dd>
          </div>
        </dl>
      </header>
    )
  },
})
