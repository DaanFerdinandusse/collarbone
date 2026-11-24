import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { roofOf } from "./derive"
import { editOnly, formatNumber, labelClass } from "./fields"
import { NumberInput, SelectInput, TextInput } from "./parts"

const KINDS = ["panel", "inverter", "battery"] as const
type Kind = (typeof KINDS)[number]
const kindLabel = (kind: Kind): string => kind.charAt(0).toUpperCase() + kind.slice(1)

const item = z.object({
  kind: z.enum(KINDS),
  model: z.string().min(1).max(120).describe("Maker and model, for example 'Aiko Neostar 2P 420 W'."),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe("How many units; leave out for one. Never for the panels: their count is the roof layout's and is shown for you."),
  warrantyYears: z.number().int().min(1).max(50).describe("Product warranty in years."),
  spec: z.string().min(1).max(120).optional().describe("One short spec line, for example '420 W, 21.6 % efficient'."),
})
type Item = z.output<typeof item>

export default defineBlock({
  type: "equipment",
  title: "Equipment",
  agent: {
    whenToUse:
      "The hardware list: the panels, the inverter and the battery if there is one, each with model, quantity and warranty. Write one panel line at most, without a quantity: it shows the total panels of the roof layout. Name the same panel wattage as the roof layout in the model.",
    avoidWhen: "Prices (use payback or financing) or the drawn roof (use roofLayout).",
  },
  schema: z.object({
    title: z.string().min(1).max(80).optional().describe("A heading; leave out for 'Equipment'."),
    items: z.array(item).min(1).max(6),
    note: z.string().min(1).max(300).optional().describe("One sentence, for example on installation or monitoring."),
  }),
  fixtures: {
    typical: {
      items: [
        { kind: "panel", model: "Aiko Neostar 2P 420 W", warrantyYears: 25, spec: "420 W, 21.6 % efficient" },
        { kind: "inverter", model: "SolarEdge SE8K", quantity: 1, warrantyYears: 12 },
        { kind: "battery", model: "Tesla Powerwall 3", quantity: 1, warrantyYears: 10, spec: "13.5 kWh usable" },
      ],
    },
    minimal: { items: [{ kind: "panel", model: "Panel 400 W", warrantyYears: 20 }] },
    extreme: {
      title: "Everything that goes on the roof, in the cellar and on the wall of the garage",
      items: [
        { kind: "panel", model: "Unbreakablemodelnamewithoutanyspacesatalltoseehowitwrapsonaphone-4200-W-Pro", warrantyYears: 50, spec: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowing-1234567" },
        { kind: "inverter", model: "Premium Hybrid String Inverter with Integrated Smart Energy Management 12 kW", quantity: 3, warrantyYears: 15, spec: "Three-phase, 12 kW, dual MPPT, 98.4 % peak efficiency, Wi-Fi and Ethernet" },
        { kind: "battery", model: "Modular Home Battery Storage Tower with Backup Gateway 27 kWh", quantity: 2, warrantyYears: 10, spec: "27 kWh usable" },
        { kind: "inverter", model: "Micro inverter 400 VA", quantity: 12, warrantyYears: 25 },
        { kind: "battery", model: "Second battery", quantity: 1, warrantyYears: 10 },
      ],
      note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer, followed by a long sentence about monitoring.",
    },
  },
  pdf: { keepTogether: true },
  // The roof layout the panel quantity is read from: 20 panels.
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
  skeleton: { minHeight: 260 },
  Render({ data, edit, doc }) {
    const panels = roofOf(doc)?.panels
    // Panels: the roof layout's count (nothing when there is no roof layout). Others: what the agent wrote, else one.
    const countOf = (entry: Item): number | undefined => (entry.kind === "panel" ? panels : (entry.quantity ?? 1))
    const setItem = (index: number, patch: Partial<Item>) =>
      edit?.set({ items: data.items.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) })

    return (
      <section className="flex flex-col gap-4">
        <h2 data-assemble="1" className="m-0 font-(family-name:--font-display) text-[26px] font-semibold leading-[1.15] wrap-anywhere">
          {data.title || edit ? (
            <span data-field="title" {...editOnly(data.title)}>
              {edit ? edit.text("title", { placeholder: "Heading (optional)" }) : data.title}
            </span>
          ) : (
            "Equipment"
          )}
        </h2>
        <ul data-assemble="2" className="m-0 list-none border-t border-(--color-hairline) p-0">
          {data.items.map((entry, index) => (
            <li
              key={index}
              className="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)_auto] gap-x-6 gap-y-1 border-b border-(--color-hairline) py-4 @max-[560px]/doc:grid-cols-[minmax(0,1fr)_auto]"
            >
              <p className={`${labelClass} m-0 pt-1 text-(--color-accent-ink) @max-[560px]/doc:col-span-2`}>
                {edit ? (
                  <SelectInput<Kind> label="Kind" value={entry.kind} options={KINDS} format={kindLabel} onValue={(kind) => setItem(index, { kind })} />
                ) : (
                  kindLabel(entry.kind)
                )}
              </p>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="m-0 font-(family-name:--font-display) text-[18px] font-semibold leading-[1.25] wrap-anywhere">
                  {edit ? <TextInput label="Model" value={entry.model} onValue={(model) => model && setItem(index, { model })} /> : entry.model}
                </p>
                {entry.spec || edit ? (
                  <p data-field={`items.${index}.spec`} {...editOnly(entry.spec)} className="m-0 font-(family-name:--font-sans) text-[14px] text-(--color-muted-foreground) wrap-anywhere">
                    {edit ? <TextInput label="Spec" value={entry.spec} onValue={(spec) => setItem(index, { spec: spec || undefined })} /> : entry.spec}
                  </p>
                ) : null}
              </div>
              <p className="m-0 flex flex-col items-end gap-1 text-right font-(family-name:--font-sans) text-[14px] tabular-nums">
                {countOf(entry) !== undefined ? (
                  <span className="wrap-anywhere">
                    {edit && entry.kind !== "panel" ? (
                      <>
                        <NumberInput label="Quantity" value={entry.quantity ?? 1} onValue={(v) => v !== undefined && v >= 1 && setItem(index, { quantity: Math.min(500, v) })} className="text-right" /> units
                      </>
                    ) : (
                      `${formatNumber(countOf(entry) ?? 0)} × `
                    )}
                  </span>
                ) : null}
                <span className="text-(--color-muted-foreground) wrap-anywhere">
                  {edit ? (
                    <>
                      <NumberInput label="Warranty in years" value={entry.warrantyYears} onValue={(v) => v !== undefined && v >= 1 && setItem(index, { warrantyYears: Math.min(50, v) })} className="text-right" /> year warranty
                    </>
                  ) : (
                    `${formatNumber(entry.warrantyYears)} year warranty`
                  )}
                </span>
              </p>
            </li>
          ))}
        </ul>
        {data.note || edit ? (
          <p data-assemble="3" data-field="note" {...editOnly(data.note)} className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.5] wrap-anywhere">
            {edit ? edit.text("note", { placeholder: "A note on installation (optional)", multiline: true }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
