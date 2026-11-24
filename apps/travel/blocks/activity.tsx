import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { clockTime, formatMinutes, formatMoney, money, photo } from "./fields"
import { MetaLine, editOnly, facts, overlay } from "./meta"
import { photoChoices, resolvePhoto } from "./photos"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
const quietInput =
  "border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"

export default defineBlock({
  type: "activity",
  title: "Activity",
  agent: {
    whenToUse:
      "One thing to do on a day: a visit, a tour, a walk, a meal or a tasting, with its time, length, price and an optional photo.",
    avoidWhen: "A hotel night (use stay), getting from A to B (use transport) or general advice (use note).",
  },
  schema: z.object({
    title: z.string().min(1).max(120),
    time: clockTime.optional().describe("Start time, HH:MM."),
    durationMinutes: z.number().int().min(5).max(1440).optional(),
    location: z.string().min(1).max(120).optional(),
    description: z.string().min(1).max(600).optional().describe("Two or three sentences in the advisor's voice."),
    price: money.optional().describe("Price per person, when there is one."),
    photo: photo.optional(),
    link: z
      .url({ protocol: /^https?$/ })
      .optional()
      .describe("The supplier's or venue's page."),
  }),
  fixtures: {
    typical: {
      title: "Pena Palace with a private guide",
      time: "09:30",
      durationMinutes: 180,
      location: "Sintra",
      description:
        "Ana meets you at the gate before the coach parties arrive and takes you through the royal apartments and up onto the terraces, where on a clear day you can see the sea.",
      price: { amount: 95, currency: "EUR" },
      photo: "sintra-palace",
      link: "https://www.example.com/sintra/pena-palace",
    },
    minimal: { title: "Free afternoon" },
    extreme: {
      title:
        "Sunset sail on the Tagus aboard a restored 1940s varino with a sommelier, cheese board and live fado guitar",
      time: "23:45",
      durationMinutes: 1440,
      location: "Doca de Santo Amaro, under the 25 de Abril bridge, Alcântara, Lisbon, by the yellow kiosk",
      description:
        "Unbelievablyextraordinarilymagnificentlyunforgettablesunsetsailingexperienceonthetagusrive is how the supplier describes it. " +
        "The boat is small and the light is golden; bring a warm layer, because the wind on the water picks up after dark. "
          .repeat(4)
          .trim(),
      price: { amount: 1_249_999.5, currency: "CHF" },
      photo: "https://images.example.com/very/long/path/to/a/photo/that/does/not/exist/sunset-sail.jpg",
      link: "https://www.example.com/tours/lisbon/sunset-sail-aboard-a-restored-varino-with-sommelier-and-fado?ref=advisor-portal&utm_source=itinerary",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 140 },
  Render({ data, edit }) {
    const image = data.photo ? resolvePhoto(data.photo) : null
    const meta = facts([
      ["durationMinutes", data.durationMinutes ? formatMinutes(data.durationMinutes) : null],
      ["location", data.location],
      ["price", data.price ? `${formatMoney(data.price.amount, data.price.currency)} per person` : null],
    ])
    const photoPicker = (position: string, attributes: object) => (
      <select
        {...attributes}
        aria-label="Photo"
        value={data.photo ?? ""}
        onChange={(event) => edit?.set({ photo: (event.currentTarget.value || undefined) as typeof data.photo })}
        className={`${label} ${position} max-w-full rounded-[7px] border border-(--color-border) bg-(--color-card) px-2 py-1.5 text-(--color-muted-foreground)`}
      >
        {photoChoices(data.photo, { optional: true }).map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    )

    return (
      <article
        className={`grid gap-x-6 gap-y-4 py-1 ${image ? "grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,38%)]" : "grid-cols-[4.5rem_minmax(0,1fr)]"} @max-[560px]/doc:grid-cols-1 @max-[560px]/doc:gap-y-3`}
      >
        <p
          data-assemble="1"
          // The time column keeps its width when there is no time, so it is marked only when it holds one.
          data-field={data.time ? "time" : undefined}
          className="m-0 pt-0.5 font-(family-name:--font-display) text-[20px] @max-[560px]/doc:empty:hidden font-semibold leading-none text-(--color-accent-ink) tabular-nums lining-nums @max-[560px]/doc:text-[17px]"
        >
          {edit ? (
            <input
              aria-label="Start time"
              // Typed as 24-hour text: a browser time field follows the viewer's locale (9:30 AM).
              inputMode="numeric"
              placeholder="09:30"
              defaultValue={data.time}
              onChange={(event) => {
                const value = event.currentTarget.value
                if (value === "" || clockTime.safeParse(value).success) edit.set({ time: value || undefined })
              }}
              className={`${quietInput} w-full`}
            />
          ) : (
            data.time
          )}
        </p>

        <div className="flex min-w-0 flex-col gap-2">
          <h3
            data-assemble="2"
            className="m-0 font-(family-name:--font-sans) text-[17px] font-semibold leading-[1.3] text-(--color-foreground) text-balance wrap-anywhere"
          >
            {edit ? edit.text("title", { placeholder: "What to do" }) : data.title}
          </h3>
          {edit ? (
            <p className={`${label} m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-(--color-muted-foreground)`}>
              <span {...editOnly(data.durationMinutes)} className="whitespace-nowrap">
                <input
                  aria-label="Minutes"
                  type="number"
                  min={5}
                  step={5}
                  defaultValue={data.durationMinutes}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber
                    edit.set({ durationMinutes: Number.isInteger(value) && value >= 5 ? value : undefined })
                  }}
                  className={`${quietInput} w-[6ch] field-sizing-content supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:min-w-[1ch] [appearance:textfield]`}
                />{" "}
                min
              </span>
              <span {...editOnly(data.location)} className="flex items-center gap-2">
                <span aria-hidden>·</span>
                {edit.text("location", { placeholder: "Place" })}
              </span>
              <span {...editOnly(data.price)} className="whitespace-nowrap">
                <span aria-hidden>· </span>
                <input
                  aria-label="Price per person"
                  type="number"
                  min={0}
                  defaultValue={data.price?.amount}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber
                    edit.set({
                      price:
                        Number.isFinite(value) && value >= 0
                          ? { amount: value, currency: data.price?.currency ?? "EUR" }
                          : undefined,
                    })
                  }}
                  className={`${quietInput} w-[7ch] field-sizing-content supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:min-w-[1ch] [appearance:textfield]`}
                />{" "}
                {data.price?.currency ?? "EUR"} per person
              </span>
            </p>
          ) : (
            <MetaLine
              data-assemble="3"
              items={meta}
              className={`${label} m-0 text-(--color-muted-foreground) wrap-anywhere`}
            />
          )}
          {data.description || edit ? (
            <p
              data-assemble="4"
              data-field="description"
              {...editOnly(data.description)}
              className="m-0 max-w-[62ch] font-(family-name:--font-document) text-[17px] leading-[1.55] text-(--color-foreground) text-pretty wrap-anywhere"
            >
              {edit
                ? edit.text("description", { placeholder: "Describe it for your client", multiline: true })
                : data.description}
            </p>
          ) : null}
          {data.link || edit ? (
            <p data-assemble="5" data-field="link" {...editOnly(data.link)} className={`${label} m-0 text-(--color-accent-ink) wrap-anywhere`}>
              {edit ? (
                edit.text("link", { placeholder: "Link to the venue" })
              ) : data.link ? (
                <a href={data.link} className="text-inherit underline decoration-(--color-hairline) underline-offset-4">
                  {new URL(data.link).hostname.replace(/^www\./, "")} ↗
                </a>
              ) : null}
            </p>
          ) : null}
          {edit && !image ? photoPicker("relative self-start", editOnly(data.photo)) : null}
        </div>

        {image ? (
          <figure
            data-assemble="6"
            data-field="photo"
            className="relative m-0 aspect-[4/3] overflow-hidden rounded-[7px] bg-(--color-surface) @max-[560px]/doc:aspect-[3/2]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- one render for editor, read page and PDF */}
            <img
              src={image.src}
              alt={image.alt ?? data.title}
              className="absolute inset-0 !size-full !max-h-none !object-cover"
            />
            {edit ? photoPicker("absolute bottom-2 left-2 right-2", overlay) : null}
          </figure>
        ) : null}
      </article>
    )
  },
})
