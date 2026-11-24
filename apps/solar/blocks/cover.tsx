import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { systemKwOf } from "./derive"
import { editOnly, formatDate, formatNumber, isoDate, labelClass } from "./fields"

export default defineBlock({
  type: "cover",
  title: "Cover",
  agent: {
    whenToUse:
      "The masthead of the proposal, exactly one, first: the homeowner, the address of the roof, the proposal date. The system size in kW is worked out from the roof layout and shown for you; never write it.",
    avoidWhen: "Any later section, or a second cover.",
  },
  schema: z.object({
    homeowner: z.string().min(1).max(120).describe("Who the proposal is for, for example 'Maria and Jan de Vries'."),
    address: z.string().min(1).max(200).describe("The address of the property with the roof."),
    date: isoDate.describe("The proposal date as YYYY-MM-DD."),
    title: z.string().min(1).max(80).optional().describe("The document title; leave out for 'Solar proposal'."),
    installer: z.string().min(1).max(120).optional().describe("The installer's company name."),
  }),
  fixtures: {
    typical: {
      homeowner: "Maria and Jan de Vries",
      address: "Zonnelaan 14, 3512 AB Utrecht",
      date: "2027-03-16",
      installer: "Amberlight Solar",
    },
    minimal: { homeowner: "J. Smith", address: "1 Oak Road", date: "2027-01-05" },
    extreme: {
      title: "A complete rooftop solar and battery proposal for the whole family estate",
      homeowner: "Dr. Maximiliaan-Alexander van der Westhuizen-Oosterhout en mevrouw Wilhelmina-Johanna",
      address:
        "Burgemeester-Rijnderslaan-Zuidwestelijke-Industriepark-Noord 1234-B, Unit 56, 1234 AB Wijk bij Duurstede, Nederland",
      date: "2027-12-31",
      installer: "Zonnepanelen-Installatiebedrijf-Westhuizen-Oosterhout-en-Zonen B.V. Utrecht",
    },
  },
  // The roof layout the system size is read from: the typical one, 20 panels of 420 W = 8.4 kW.
  fixtureDoc: [
    {
      type: "roofLayout",
      data: {
        planes: [
          { label: "South roof", panels: 12, columns: 4, orientation: "south", tilt: 35 },
          { label: "Garage", panels: 8, columns: 4, orientation: "west", tilt: 20 },
        ],
        panelWatts: 420,
      },
    },
  ],
  pdf: { keepTogether: true },
  skeleton: { minHeight: 240 },
  Render({ data, edit, doc }) {
    const systemKw = systemKwOf(doc)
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
          {systemKw !== undefined ? (
            <div data-assemble="6" className="min-w-0">
              <dt className={`${labelClass} text-(--color-muted-foreground)`}>System size</dt>
              <dd className="m-0 mt-1 font-(family-name:--font-display) text-[30px] font-semibold leading-none tabular-nums text-(--color-accent-ink) wrap-anywhere">
                {formatNumber(systemKw, Number.isInteger(systemKw) ? 0 : 1)} kW
              </dd>
            </div>
          ) : null}
        </dl>
      </header>
    )
  },
})
