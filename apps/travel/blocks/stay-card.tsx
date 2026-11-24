import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { formatDate, formatMoney, isoDate, money, photo } from "./fields"
import { DateField, editOnly, overlay } from "./meta"
import { photoChoices, resolvePhoto } from "./photos"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
const quietInput =
  "border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"

const BOARDS = ["Room only", "Breakfast included", "Half board", "Full board", "All inclusive"] as const

export default defineBlock({
  type: "stay",
  title: "Stay",
  agent: {
    whenToUse:
      "One hotel or other lodging for one or more nights: name, room, nights, check-in and check-out, board, price per night and a photo. Put it under the day of check-in.",
    avoidWhen: "A restaurant or a day visit (use activity).",
  },
  schema: z
    .object({
      name: z.string().min(1).max(120),
      nights: z.number().int().min(1).max(90),
      location: z.string().min(1).max(120).optional().describe("Neighbourhood and town, for example 'Chiado, Lisbon'."),
      checkIn: isoDate.optional(),
      checkOut: isoDate.optional(),
      roomType: z.string().min(1).max(120).optional(),
      board: z.enum(BOARDS).optional(),
      pricePerNight: money.optional().describe("Price per night for the room, from the supplier."),
      description: z.string().min(1).max(600).optional(),
      amenities: z.array(z.string().min(1).max(40)).max(12).optional(),
      photo: photo.optional(),
    })
    .refine((stay) => !stay.checkIn || !stay.checkOut || stay.checkOut > stay.checkIn, {
      message: "checkOut must be after checkIn",
      path: ["checkOut"],
    }),
  fixtures: {
    typical: {
      name: "Casa do Largo",
      nights: 3,
      location: "Chiado, Lisbon",
      checkIn: "2027-05-14",
      checkOut: "2027-05-17",
      roomType: "Deluxe room with balcony",
      board: "Breakfast included",
      pricePerNight: { amount: 240, currency: "EUR" },
      description:
        "A restored 19th-century townhouse on a quiet square, five minutes' walk from the river. Ask for the top floor: the balcony looks over the rooftops to the water.",
      amenities: ["Balcony", "Rooftop bar", "Late checkout"],
      photo: "lisbon-hotel-room",
    },
    minimal: { name: "Pensão Flor", nights: 1 },
    extreme: {
      name: "Schlosshotel Kronberg (Hotel Friedrichshof) Kronberg im Taunus, Member of the Leading Hotels of the World",
      nights: 90,
      location:
        "Rua do Século, between the Jardim do Príncipe Real and the Miradouro de São Pedro de Alcântara, Lisbon",
      checkIn: "2027-12-30",
      checkOut: "2028-03-29",
      roomType: "Donnersmarckstrasse-Panoramasuite-mit-Gartenzugang-und-Kamin-und-privatem-Weinkeller-im-Erdgeschoss",
      board: "All inclusive",
      pricePerNight: { amount: 1_249_999.99, currency: "CHF" },
      description:
        "Rooftopterracewithheatedinfinitypoolopenallyearroundforhotelguestsonlybookingrequiredatdesk. " +
        "Bring good shoes. ".repeat(28).trim(),
      amenities: [
        "Heated outdoor infinity pool",
        "Spa",
        "Michelin-starred restaurant",
        "Private wine cellar tastings",
        "Valet parking",
        "Butler service",
        "Gym",
        "Library",
        "Kids club",
        "Helipad",
        "Babysitting on request",
        "Allergy-friendly-hypoallergenic-room",
      ],
      photo: "https://images.example.com/very/long/path/to/a/photo/that/does/not/exist/schlosshotel.jpg",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 240 },
  Render({ data, edit }) {
    const image = data.photo ? resolvePhoto(data.photo) : null
    const facts: { term: string; detail: string; field: string }[] = [
      ...(data.checkIn ? [{ term: "Check-in", detail: formatDate(data.checkIn), field: "checkIn" }] : []),
      ...(data.checkOut ? [{ term: "Check-out", detail: formatDate(data.checkOut), field: "checkOut" }] : []),
      ...(data.roomType ? [{ term: "Room", detail: data.roomType, field: "roomType" }] : []),
      ...(data.board ? [{ term: "Board", detail: data.board, field: "board" }] : []),
    ]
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
        className={`grid overflow-hidden rounded-[11px] font-(family-name:--font-sans) border border-(--color-border) bg-(--color-card) ${image ? "grid-cols-[minmax(0,40%)_minmax(0,1fr)]" : "grid-cols-1"} @max-[560px]/doc:grid-cols-1`}
      >
        {image ? (
          <figure
            data-assemble="1"
            data-field="photo"
            className="relative m-0 min-h-60 bg-(--color-surface) @max-[560px]/doc:aspect-[3/2] @max-[560px]/doc:min-h-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- one render for editor, read page and PDF */}
            <img
              src={image.src}
              alt={image.alt ?? data.name}
              className="absolute inset-0 !size-full !max-h-none !object-cover"
            />
            {edit ? photoPicker("absolute bottom-2 left-2 right-2", overlay) : null}
          </figure>
        ) : null}

        <div className="flex min-w-0 flex-col gap-4 p-6 @max-[560px]/doc:p-5">
          <header className="flex flex-col gap-1.5">
            <p data-assemble="2" className={`${label} m-0 text-(--color-accent-ink)`}>
              Stay ·{" "}
              {edit ? (
                <input
                  aria-label="Nights"
                  type="number"
                  min={1}
                  defaultValue={data.nights}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber
                    if (Number.isInteger(value) && value >= 1) edit.set({ nights: value })
                  }}
                  className={`${quietInput} w-[3ch] field-sizing-content supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:min-w-[1ch]`}
                />
              ) : (
                data.nights
              )}{" "}
              {data.nights === 1 ? "night" : "nights"}
            </p>
            <h3
              data-assemble="3"
              className="m-0 font-(family-name:--font-display) text-[23px] font-semibold leading-[1.15] text-(--color-foreground) text-balance wrap-anywhere"
            >
              {edit ? edit.text("name", { placeholder: "Hotel name" }) : data.name}
            </h3>
            {data.location || edit ? (
              <p data-field="location" {...editOnly(data.location)} className="m-0 text-[13.5px] leading-snug text-(--color-muted-foreground) wrap-anywhere">
                {edit ? edit.text("location", { placeholder: "Neighbourhood, town" }) : data.location}
              </p>
            ) : null}
            {edit && !image ? photoPicker("mt-1 self-start", editOnly(data.photo)) : null}
          </header>

          {edit ? (
            <dl
              {...editOnly(facts)}
              className="m-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-x-5 gap-y-3 border-t border-(--color-hairline) pt-4"
            >
              {(["checkIn", "checkOut"] as const).map((field) => (
                <div key={field} {...editOnly(data[field])} className="flex min-w-0 flex-col gap-1">
                  <dt className={`${label} text-(--color-faint)`}>{field === "checkIn" ? "Check-in" : "Check-out"}</dt>
                  <dd className="m-0 text-[14px]">
                    <DateField
                      value={data[field]}
                      label={field === "checkIn" ? "Check-in" : "Check-out"}
                      format={(iso) => formatDate(iso)}
                      onChange={(value) => edit.set({ [field]: value })}
                    />
                  </dd>
                </div>
              ))}
              <div {...editOnly(data.roomType)} className="flex min-w-0 flex-col gap-1">
                <dt className={`${label} text-(--color-faint)`}>Room</dt>
                <dd className="m-0 text-[14px]">{edit.text("roomType", { placeholder: "Room type" })}</dd>
              </div>
              <div {...editOnly(data.board)} className="flex min-w-0 flex-col gap-1">
                <dt className={`${label} text-(--color-faint)`}>Board</dt>
                <dd className="m-0 text-[14px]">
                  <select
                    aria-label="Board"
                    value={data.board ?? ""}
                    onChange={(event) =>
                      edit.set({
                        board: (event.currentTarget.value || undefined) as (typeof BOARDS)[number] | undefined,
                      })
                    }
                    className={`${quietInput} w-full`}
                  >
                    <option value="">Not stated</option>
                    {BOARDS.map((board) => (
                      <option key={board}>{board}</option>
                    ))}
                  </select>
                </dd>
              </div>
            </dl>
          ) : facts.length > 0 ? (
            <dl
              data-assemble="4"
              className="m-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-x-5 gap-y-3 border-t border-(--color-hairline) pt-4"
            >
              {facts.map((fact) => (
                <div key={fact.term} data-field={fact.field} className="flex min-w-0 flex-col gap-1">
                  <dt className={`${label} text-(--color-faint)`}>{fact.term}</dt>
                  <dd className="m-0 text-[14px] leading-snug text-(--color-foreground) wrap-anywhere">
                    {fact.detail}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {data.description || edit ? (
            <p
              data-assemble="5"
              data-field="description"
              {...editOnly(data.description)}
              className="m-0 font-(family-name:--font-document) text-[16.5px] leading-[1.55] text-(--color-foreground) text-pretty wrap-anywhere"
            >
              {edit ? edit.text("description", { placeholder: "Why this hotel", multiline: true }) : data.description}
            </p>
          ) : null}

          {(data.amenities?.length ?? 0) > 0 || data.pricePerNight || edit ? (
            <footer
              data-assemble="6"
              {...editOnly(data.amenities?.length || data.pricePerNight)}
              className="mt-auto flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-(--color-hairline) pt-4"
            >
              {data.amenities && data.amenities.length > 0 ? (
                <ul data-field="amenities" className="m-0 flex min-w-0 flex-[1_1_14rem] list-none flex-wrap gap-1.5 p-0">
                  {data.amenities.map((amenity, index) => (
                    <li
                      key={index}
                      className="min-w-0 rounded-[4px] border border-(--color-hairline) bg-(--color-background) px-2 py-0.5 text-[12px] leading-[1.5] text-(--color-muted-foreground) wrap-anywhere"
                    >
                      {amenity}
                    </li>
                  ))}
                </ul>
              ) : null}
              {data.pricePerNight || edit ? (
                <p data-field="pricePerNight" {...editOnly(data.pricePerNight)} className="m-0 ml-auto flex min-w-0 items-baseline gap-2 text-right">
                  <span className="font-(family-name:--font-display) text-[22px] font-semibold leading-none text-(--color-foreground) tabular-nums lining-nums wrap-anywhere">
                    {edit ? (
                      <input
                        aria-label="Price per night"
                        type="number"
                        min={0}
                        defaultValue={data.pricePerNight?.amount}
                        onChange={(event) => {
                          const value = event.currentTarget.valueAsNumber
                          edit.set({
                            pricePerNight:
                              Number.isFinite(value) && value >= 0
                                ? { amount: value, currency: data.pricePerNight?.currency ?? "EUR" }
                                : undefined,
                          })
                        }}
                        className={`${quietInput} w-[7ch] text-right`}
                      />
                    ) : data.pricePerNight ? (
                      formatMoney(data.pricePerNight.amount, data.pricePerNight.currency)
                    ) : null}
                  </span>
                  <span className={`${label} text-(--color-muted-foreground)`}>
                    {edit ? `${data.pricePerNight?.currency ?? "EUR"} / night` : "per night"}
                  </span>
                </p>
              ) : null}
            </footer>
          ) : null}
        </div>
      </article>
    )
  },
})
