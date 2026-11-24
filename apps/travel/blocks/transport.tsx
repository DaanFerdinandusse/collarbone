import { defineBlock } from "@collarbone/skeleton/blocks"
import { Bus, Car, CarTaxiFront, Plane, Ship, TrainFront, type LucideIcon } from "lucide-react"
import { z } from "zod"

import { clockTime, formatMinutes } from "./fields"
import { ChoiceField, editOnly } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"
const quietInput =
  "border-0 border-b border-dotted border-(--color-border) bg-transparent p-0 text-inherit [font:inherit]"

const MODES = {
  flight: { icon: Plane, name: "Flight" },
  train: { icon: TrainFront, name: "Train" },
  car: { icon: Car, name: "Car" },
  ferry: { icon: Ship, name: "Ferry" },
  bus: { icon: Bus, name: "Bus" },
  transfer: { icon: CarTaxiFront, name: "Private transfer" },
} as const satisfies Record<string, { icon: LucideIcon; name: string }>

type Mode = keyof typeof MODES
const MODE_KEYS = Object.keys(MODES) as [Mode, ...Mode[]]

export default defineBlock({
  type: "transport",
  title: "Transport",
  agent: {
    whenToUse:
      "One leg of getting from A to B: a flight, train, ferry, bus, hire car or private transfer, shown as a ticket with times, carrier and booking reference.",
    avoidWhen: "A sightseeing tour (use activity) or a hotel (use stay).",
  },
  schema: z.object({
    mode: z.enum(MODE_KEYS),
    from: z.string().min(1).max(120).describe("Departure place, for example 'Lisbon Santa Apolónia'."),
    to: z.string().min(1).max(120).describe("Arrival place."),
    fromCode: z.string().min(1).max(8).optional().describe("Airport or station code, for example 'LIS'."),
    toCode: z.string().min(1).max(8).optional(),
    departs: clockTime.optional(),
    arrives: clockTime.optional(),
    durationMinutes: z.number().int().min(1).max(4320).optional(),
    carrier: z.string().min(1).max(80).optional().describe("Airline, rail company or driver service."),
    service: z.string().min(1).max(40).optional().describe("Flight or train number, for example 'TP 1947'."),
    travelClass: z.string().min(1).max(40).optional().describe("Cabin or class, for example 'First class'."),
    reference: z
      .string()
      .min(1)
      .max(40)
      .optional()
      .describe("Booking reference exactly as the supplier wrote it. Leave out when not booked; never invent one."),
    note: z.string().min(1).max(300).optional().describe("A practical line: meeting point, luggage, platform."),
  }),
  fixtures: {
    typical: {
      mode: "train",
      from: "Lisbon Santa Apolónia",
      to: "Porto Campanhã",
      departs: "09:39",
      arrives: "12:28",
      durationMinutes: 169,
      carrier: "CP",
      service: "Alfa Pendular 125",
      travelClass: "Comfort class",
      reference: "CP-48K2QZ",
      note: "Coach 2, seats 41 and 42. Sit on the left for the sea views after Coimbra.",
    },
    minimal: { mode: "transfer", from: "Hotel", to: "Airport" },
    extreme: {
      mode: "flight",
      from: "Aeropuerto Adolfo Suárez Madrid-Barajas, Terminal 4S satellite, gates S20 to S56",
      to: "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch International Heliport and Ferry Terminal",
      fromCode: "MADT4S",
      toCode: "LLANFAIR",
      departs: "23:55",
      arrives: "00:05",
      durationMinutes: 4320,
      carrier: "Compagnie Nationale Royal Air Maroc Express Regional Partner Operated Services",
      service: "AT 1234567890",
      travelClass: "Business Flex Plus with lounge",
      reference: "CONFIRMATIONPENDING-1234567890-ABCDEFGHI",
      note: "Checkinclosessixtyminutesbeforedepartureattheinternationaltransferdeskonthelowerlevelplease — bring both passports and the printed visa letters, and allow time for the shuttle train between terminals.",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 150 },
  Render({ data, edit }) {
    const mode = MODES[data.mode]
    const Icon = mode.icon
    // The stub (the torn-off part of a ticket) holds the booking details; a carrier alone joins the label.
    const ticketed = Boolean(edit || data.service || data.travelClass || data.reference)
    // In edit mode an empty stub waits below the ticket until the person works in the block.
    const stubFilled = Boolean(data.carrier || data.service || data.travelClass || data.reference)
    const stub = ticketed
      ? [
          { term: data.mode === "flight" ? "Airline" : "Carrier", detail: data.carrier, field: "carrier" as const },
          { term: data.mode === "flight" ? "Flight" : "Service", detail: data.service, field: "service" as const },
          { term: "Class", detail: data.travelClass, field: "travelClass" as const },
          { term: "Reference", detail: data.reference, field: "reference" as const },
        ].filter((row) => edit || row.detail)
      : []
    const twoColumns = edit ? stubFilled : stub.length > 0

    const endpoint = (side: "from" | "to") => {
      const time = side === "from" ? data.departs : data.arrives
      const code = side === "from" ? data.fromCode : data.toCode
      const timeField = side === "from" ? "departs" : "arrives"
      const codeField = side === "from" ? "fromCode" : "toCode"
      return (
        <div className={`flex min-w-0 flex-col gap-1.5 ${side === "to" ? "items-end text-right" : ""}`}>
          {time || edit ? (
            <span
              data-field={timeField}
              {...editOnly(time)}
              className="font-(family-name:--font-display) text-[28px] font-semibold leading-none text-(--color-foreground) tabular-nums lining-nums @max-[560px]/doc:text-[23px]"
            >
              {edit ? (
                <input
                  aria-label={side === "from" ? "Departs" : "Arrives"}
                  // Typed as 24-hour text: a browser time field follows the viewer's locale (9:30 AM).
                  inputMode="numeric"
                  placeholder="09:30"
                  defaultValue={time}
                  onChange={(event) => {
                    const value = event.currentTarget.value
                    if (value === "" || clockTime.safeParse(value).success)
                      edit.set({ [timeField]: value || undefined })
                  }}
                  className={`${quietInput} w-[5.5ch] ${side === "to" ? "text-right" : ""}`}
                />
              ) : (
                time
              )}
            </span>
          ) : null}
          <span className="text-[14px] font-semibold leading-snug text-(--color-foreground) text-balance wrap-anywhere">
            {edit ? edit.text(side, { placeholder: side === "from" ? "From" : "To" }) : data[side]}
          </span>
          {code || edit ? (
            <span data-field={codeField} {...editOnly(code)} className={`${label} text-(--color-muted-foreground) wrap-anywhere`}>
              {edit ? edit.text(codeField, { placeholder: "Code" }) : code}
            </span>
          ) : null}
        </div>
      )
    }

    return (
      <article
        className={`grid overflow-hidden rounded-[11px] font-(family-name:--font-sans) border border-(--color-border) bg-(--color-card) ${twoColumns ? "grid-cols-[minmax(0,1fr)_minmax(0,13.5rem)]" : "grid-cols-1"} @max-[560px]/doc:grid-cols-1`}
      >
        <div className="flex min-w-0 flex-col gap-5 p-6 @max-[560px]/doc:p-5">
          <p data-assemble="1" className={`${label} m-0 flex items-center gap-2 text-(--color-accent-ink)`}>
            <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
            {edit ? (
              <ChoiceField
                value={data.mode}
                label="Mode"
                options={MODE_KEYS.map((key) => ({ value: key, text: MODES[key].name }))}
                onChange={(next) => edit.set({ mode: next })}
              />
            ) : (
              <span className="wrap-anywhere">
                {mode.name}
                {!ticketed && data.carrier ? <span data-field="carrier"> · {data.carrier}</span> : null}
              </span>
            )}
          </p>

          <div
            data-assemble="2"
            className="grid grid-cols-[minmax(0,1fr)_minmax(3.5rem,0.7fr)_minmax(0,1fr)] items-start gap-4 @max-[560px]/doc:gap-3"
          >
            {endpoint("from")}
            <div className="flex min-w-0 flex-col items-center gap-2 pt-3" aria-hidden={!data.durationMinutes && !edit}>
              <div className="flex w-full items-center gap-2 text-(--color-faint)">
                <span className="h-px flex-1 bg-(--color-border)" />
                <Icon aria-hidden className="size-4 shrink-0 text-(--color-muted-foreground)" strokeWidth={1.5} />
                <span className="h-px flex-1 bg-(--color-border)" />
              </div>
              {data.durationMinutes || edit ? (
                <span data-field="durationMinutes" {...editOnly(data.durationMinutes)} className={`${label} text-center text-(--color-faint)`}>
                  {edit ? (
                    <>
                      <input
                        aria-label="Minutes"
                        type="number"
                        min={1}
                        defaultValue={data.durationMinutes}
                        onChange={(event) => {
                          const value = event.currentTarget.valueAsNumber
                          edit.set({ durationMinutes: Number.isInteger(value) && value >= 1 ? value : undefined })
                        }}
                        className={`${quietInput} w-[5ch] text-center`}
                      />{" "}
                      min
                    </>
                  ) : data.durationMinutes ? (
                    formatMinutes(data.durationMinutes)
                  ) : null}
                </span>
              ) : null}
            </div>
            {endpoint("to")}
          </div>

          {data.note || edit ? (
            <p
              data-assemble="3"
              data-field="note"
              {...editOnly(data.note)}
              className="m-0 border-t border-(--color-hairline) pt-4 text-[13.5px] leading-[1.55] text-(--color-muted-foreground) text-pretty wrap-anywhere"
            >
              {edit
                ? edit.text("note", { placeholder: "Platform, meeting point, luggage", multiline: true })
                : data.note}
            </p>
          ) : null}
        </div>

        {stub.length > 0 ? (
          <dl
            data-assemble="4"
            {...editOnly(stubFilled)}
            className={`m-0 flex min-w-0 flex-col gap-3.5 border-dashed border-(--color-border) bg-(--color-background) p-6 @max-[560px]/doc:grid @max-[560px]/doc:grid-cols-2 @max-[560px]/doc:border-l-0 @max-[560px]/doc:border-t @max-[560px]/doc:p-5 ${twoColumns ? "border-l" : "grid grid-cols-4 border-t @max-[560px]/doc:grid-cols-2"}`}
          >
            {stub.map((row) => (
              <div key={row.field} data-field={row.field} {...editOnly(row.detail)} className="flex min-w-0 flex-col gap-1">
                <dt className={`${label} text-(--color-faint)`}>{row.term}</dt>
                <dd
                  className={`m-0 text-[14px] leading-snug text-(--color-foreground) wrap-anywhere ${row.field === "reference" ? "font-(family-name:--font-mono) tracking-[0.06em]" : ""}`}
                >
                  {edit ? edit.text(row.field, { placeholder: row.term }) : row.detail}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </article>
    )
  },
})
