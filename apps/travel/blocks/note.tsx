import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { ChoiceField, editOnly } from "./meta"

const label = "font-(family-name:--font-mono) text-[10px] font-medium uppercase leading-[1.3] tracking-[0.14em]"

const TONES = {
  info: { kicker: "Advisor's tip" },
  important: { kicker: "Important" },
} as const

type Tone = keyof typeof TONES

export default defineBlock({
  type: "note",
  title: "Note",
  agent: {
    whenToUse:
      "A short aside for the client. Tone 'info' (the default) for the advisor's personal tip; tone 'important' for something they must not miss: passports, deadlines, closures, dress codes.",
    avoidWhen: "Ordinary description (write a paragraph) or anything with a time or price (use activity).",
  },
  schema: z.object({
    text: z.string().min(1).max(600),
    title: z
      .string()
      .min(1)
      .max(80)
      .optional()
      .describe("Replaces the default label ('Advisor's tip' or 'Important')."),
    tone: z.enum(["info", "important"]).optional(),
  }),
  fixtures: {
    typical: {
      text: "For your last night, walk down to the little tascas behind the cathedral. They take no reservations, so arrive at seven and put your name on the list.",
    },
    minimal: { text: "Bring a light jacket for the evenings." },
    extreme: {
      title: "Passports, visas and the European entry system for non-Schengen travellers",
      tone: "important",
      text:
        "Check that every passport is valid for at least three months after your return date. " +
        "Etiasregistrationnumbersmustbeprintedandcarriedtogetherwithyourpassportatalltimesduringthetrip — " +
        "the airline will ask for it at check-in. " +
        "Keep copies of everything in your email and on paper. ".repeat(6).trim(),
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 88 },
  Render({ data, edit }) {
    const tone: Tone = data.tone ?? "info"
    const important = tone === "important"

    return (
      <aside
        className={
          important
            ? "flex flex-col gap-2 rounded-[11px] border border-(--color-brand)/30 bg-(--color-card) px-6 py-5 @max-[560px]/doc:px-5"
            : "flex flex-col gap-2 border-l-2 border-(--color-accent) py-1 pl-6 @max-[560px]/doc:pl-5"
        }
      >
        <p
          data-assemble="1"
          className={`${label} m-0 flex flex-wrap items-center gap-2 ${important ? "text-(--color-brand)" : "text-(--color-accent-ink)"}`}
        >
          {edit ? (
            <>
              <ChoiceField
                value={tone}
                label="Tone"
                options={(Object.keys(TONES) as Tone[]).map((key) => ({ value: key, text: TONES[key].kicker }))}
                onChange={(next) => edit.set({ tone: next })}
              />
              <span {...editOnly(data.title)} className="flex items-center gap-2">
                <span aria-hidden>·</span>
                {edit.text("title", { placeholder: "Own label (optional)" })}
              </span>
            </>
          ) : (
            <span className="wrap-anywhere" data-field={data.title ? "title" : undefined}>
              {data.title ?? TONES[tone].kicker}
            </span>
          )}
        </p>
        <p
          data-assemble="2"
          className={
            important
              ? "m-0 font-(family-name:--font-sans) text-[15px] leading-[1.55] text-(--color-foreground) text-pretty wrap-anywhere"
              : "m-0 font-(family-name:--font-document) text-[19px] italic leading-[1.45] text-(--color-foreground) text-pretty wrap-anywhere"
          }
        >
          {edit ? edit.text("text", { placeholder: "Write the note", multiline: true }) : data.text}
        </p>
      </aside>
    )
  },
})
