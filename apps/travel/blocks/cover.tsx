import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { formatDate, formatDateRange, isoDate, photo } from "./fields"
import { DateField, editOnly, facts, overlay } from "./meta"
import { photoChoices, resolvePhoto } from "./photos"

const label = "font-(family-name:--font-mono) text-[10.5px] font-medium uppercase leading-[1.3] tracking-[0.16em]"

export default defineBlock({
  type: "cover",
  title: "Cover",
  agent: {
    whenToUse:
      "The masthead that opens the itinerary: trip title, destination, travel dates, who it is for and a hero photo. Exactly one, as the first block.",
    avoidWhen: "The start of a day (use dayHeader) or a photo inside the trip (use gallery).",
  },
  schema: z
    .object({
      title: z.string().min(1).max(120).describe("The trip's name, for example 'Lisbon to Porto, slowly'."),
      destination: z.string().min(1).max(120).describe("Where, for example 'Portugal'."),
      startDate: isoDate,
      endDate: isoDate,
      subtitle: z.string().min(1).max(240).optional().describe("One line that sets the mood of the trip."),
      preparedFor: z
        .string()
        .min(1)
        .max(120)
        .optional()
        .describe("The client's name(s), as the advisor addresses them."),
      travellers: z.number().int().min(1).max(60).optional(),
      advisor: z.string().min(1).max(120).optional().describe("The travel advisor's name; never invent one."),
      photo: photo.optional().describe("The hero photo: a library id or an https URL."),
    })
    .refine((cover) => cover.endDate >= cover.startDate, { message: "endDate is before startDate", path: ["endDate"] }),
  fixtures: {
    typical: {
      title: "Lisbon to Porto, slowly",
      destination: "Portugal",
      startDate: "2027-05-14",
      endDate: "2027-05-19",
      subtitle: "Five days of tiled streets, a palace in the clouds and a river lined with vines.",
      preparedFor: "Anna & Tom Whitfield",
      travellers: 2,
      advisor: "Marta Reis",
      photo: "lisbon-alfama-rooftops",
    },
    minimal: { title: "Weekend in Porto", destination: "Porto", startDate: "2027-03-05", endDate: "2027-03-07" },
    extreme: {
      title:
        "Llanfairpwllgwyngyll to Santa Maria da Feira: the extended family reunion grand tour of northern Portugal",
      destination: "Vila Nova de Foz Côa, Torre de Moncorvo and Freixo de Espada à Cinta, Trás-os-Montes",
      startDate: "2027-12-30",
      endDate: "2028-01-04",
      subtitle:
        "A SupercalifragilisticexpialidociousSupercalifragilisticexpialidociousSupercalifragilisticexp wordy subtitle that keeps going long after the point, as subtitles written at midnight tend to.",
      preparedFor: "Maximiliane Alexandra von Hohenzollern-Sigmaringen and Bartholomew Featherstonehaugh-Cholmondeley",
      travellers: 60,
      advisor: "Maria da Conceição Albuquerque de Vasconcelos e Sousa",
      photo: "https://images.example.com/very/long/path/to/a/photo/that/does/not/exist/hero-image-final-v3.jpg",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 300 },
  Render({ data, edit }) {
    const hero = data.photo ? resolvePhoto(data.photo) : null
    const who = facts([
      ["preparedFor", data.preparedFor],
      ["travellers", data.travellers ? `${data.travellers} ${data.travellers === 1 ? "traveller" : "travellers"}` : null],
    ])
    const photoPicker = (position: string, attributes: object) => (
      <select
        {...attributes}
        aria-label="Hero photo"
        value={data.photo ?? ""}
        onChange={(event) => edit?.set({ photo: (event.currentTarget.value || undefined) as typeof data.photo })}
        className={`${label} ${position} rounded-[7px] border border-(--color-border) bg-(--color-card) px-2 py-1.5 text-(--color-muted-foreground)`}
      >
        {photoChoices(data.photo, { optional: true }).map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    )

    return (
      <header className="flex flex-col">
        {hero ? (
          <figure
            data-assemble="1"
            data-field="photo"
            className="relative m-0 mb-8 aspect-[21/9] overflow-hidden rounded-[11px] bg-(--color-surface) @max-[560px]/doc:mb-6 @max-[560px]/doc:aspect-[4/5] print:aspect-[2/1]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- one render for editor, read page and PDF */}
            <img
              src={hero.src}
              alt={hero.alt ?? data.title}
              className="absolute inset-0 !size-full !max-h-none !object-cover"
            />
            {edit ? photoPicker("absolute right-3 top-3 max-w-[60%]", overlay) : null}
          </figure>
        ) : edit ? (
          photoPicker("mb-6 max-w-full self-start", editOnly(data.photo))
        ) : null}

        <div className="grid grid-cols-[minmax(0,1fr)_fit-content(22rem)] items-end gap-x-10 gap-y-6 @max-[560px]/doc:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-3">
            <p
              data-assemble="2"
              className={`${label} m-0 flex items-center gap-3 text-(--color-accent-ink) wrap-anywhere`}
            >
              {edit ? edit.text("destination", { placeholder: "Destination" }) : data.destination}
            </p>
            <h1
              data-assemble="3"
              className="m-0 font-(family-name:--font-display) text-[clamp(2.25rem,1.4rem+3cqw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.015em] text-(--color-foreground) text-balance wrap-anywhere"
            >
              {edit ? edit.text("title", { placeholder: "Trip title" }) : data.title}
            </h1>
            {data.subtitle || edit ? (
              <p
                data-assemble="4"
                data-field="subtitle"
                {...editOnly(data.subtitle)}
                className="m-0 max-w-[40ch] font-(family-name:--font-document) text-[21px] italic leading-[1.35] text-(--color-muted-foreground) text-pretty wrap-anywhere"
              >
                {edit
                  ? edit.text("subtitle", { placeholder: "A line that sets the mood", multiline: true })
                  : data.subtitle}
              </p>
            ) : null}
          </div>

          <dl
            data-assemble="5"
            className="m-0 grid min-w-0 font-(family-name:--font-sans) grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 border-l border-(--color-hairline) pl-6 @max-[560px]/doc:border-l-0 @max-[560px]/doc:border-t @max-[560px]/doc:pl-0 @max-[560px]/doc:pt-5"
          >
            <dt className={`${label} self-baseline text-(--color-faint)`}>When</dt>
            <dd className="m-0 self-baseline text-[14px] leading-snug text-(--color-foreground)">
              {edit ? (
                <span className="flex flex-wrap items-center gap-x-2">
                  {(["startDate", "endDate"] as const).map((field, index) => (
                    <span key={field}>
                      {index > 0 ? <span aria-hidden>– </span> : null}
                      <DateField
                        value={data[field]}
                        label={field === "startDate" ? "First day" : "Last day"}
                        format={(iso) => formatDate(iso)}
                        onChange={(value) => {
                          if (value) edit.set({ [field]: value })
                        }}
                      />
                    </span>
                  ))}
                </span>
              ) : (
                formatDateRange(data.startDate, data.endDate)
              )}
            </dd>
            {who.length > 0 || edit ? (
              <>
                <dt {...editOnly(who)} className={`${label} self-baseline text-(--color-faint)`}>
                  For
                </dt>
                <dd {...editOnly(who)} className="m-0 flex min-w-0 flex-col self-baseline text-[14px] leading-snug text-(--color-foreground) wrap-anywhere">
                  {edit ? (
                    <>
                      {edit.text("preparedFor", { placeholder: "Client's name" })}
                      <span className="text-(--color-muted-foreground)">
                        <input
                          aria-label="Travellers"
                          type="number"
                          min={1}
                          max={60}
                          defaultValue={data.travellers}
                          onChange={(event) => {
                            const value = event.currentTarget.valueAsNumber
                            edit.set({ travellers: Number.isInteger(value) && value >= 1 ? value : undefined })
                          }}
                          className="w-[3ch] field-sizing-content supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:min-w-[1ch] border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [appearance:textfield]"
                        />{" "}
                        travellers
                      </span>
                    </>
                  ) : (
                    who.map((line) => (
                      <span key={line.field} data-field={line.field}>
                        {line.text}
                      </span>
                    ))
                  )}
                </dd>
              </>
            ) : null}
            {data.advisor || edit ? (
              <>
                <dt {...editOnly(data.advisor)} className={`${label} self-baseline text-(--color-faint)`}>
                  Advisor
                </dt>
                <dd
                  data-field="advisor"
                  {...editOnly(data.advisor)}
                  className="m-0 self-baseline font-(family-name:--font-document) text-[17px] italic leading-snug text-(--color-foreground) wrap-anywhere"
                >
                  {edit ? edit.text("advisor", { placeholder: "Your name" }) : data.advisor}
                </dd>
              </>
            ) : null}
          </dl>
        </div>
      </header>
    )
  },
})
