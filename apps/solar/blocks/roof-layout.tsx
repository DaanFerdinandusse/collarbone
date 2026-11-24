import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import {
  azimuthOf,
  editOnly,
  formatNumber,
  labelClass,
  ORIENTATIONS,
  orientationLabel,
  panelTotal,
  rowsOf,
  type Orientation,
} from "./fields"
import { NumberInput, SelectInput, TextInput } from "./parts"

const plane = z.object({
  label: z.string().min(1).max(60).describe("The roof plane, for example 'South roof' or 'Garage'."),
  panels: z.number().int().min(1).max(60).describe("How many panels sit on this plane."),
  columns: z
    .number()
    .int()
    .min(1)
    .max(12)
    .describe("Panels per row. Rows are worked out from the panel count; the last row may be partly filled."),
  orientation: z.enum(ORIENTATIONS).describe("The compass direction the plane faces."),
  tilt: z.number().int().min(0).max(60).describe("The roof pitch in degrees; 0 is flat."),
})
type Plane = z.output<typeof plane>

// One roof plane drawn from above: the roof, the panels in rows and columns, a compass arrow for the facing
// direction and a side profile for the tilt. Text lives in HTML next to it, never inside the SVG.
const W = 320
const H = 210
const ASPECT = 1.6 // panel height / width, portrait

function PlaneDrawing({ item }: { item: Plane }) {
  const rows = rowsOf(item)
  const area = { x: 28, y: 28, w: 214, h: 150 }
  const cell = Math.min(area.w / item.columns, area.h / (rows * ASPECT))
  const pw = cell * 0.92
  const ph = cell * ASPECT * 0.92
  const gridW = cell * item.columns
  const gridH = cell * ASPECT * rows
  const ox = area.x + (area.w - gridW) / 2
  const oy = area.y + (area.h - gridH) / 2
  const azimuth = azimuthOf(item.orientation)
  const tilt = (item.tilt * Math.PI) / 180
  // Side profile (bottom right): ground line and a roof line rising at the tilt.
  const sx = 262
  const sy = 176
  const run = 40
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${item.label}: ${item.panels} panels`} className="block h-auto w-full">
      <rect x="6" y="6" width={W - 12} height={H - 12} rx="8" className="fill-(--color-surface) stroke-(--color-border)" />
      <rect x={area.x - 10} y={area.y - 10} width={area.w + 20} height={area.h + 20} rx="3" className="fill-(--color-surface-2) stroke-(--color-border)" />
      {Array.from({ length: item.panels }, (_, index) => {
        const row = Math.floor(index / item.columns)
        const col = index % item.columns
        return (
          <rect
            key={index}
            x={ox + col * cell + (cell - pw) / 2}
            y={oy + row * cell * ASPECT + (cell * ASPECT - ph) / 2}
            width={pw}
            height={ph}
            rx="1.5"
            className="fill-(--color-foreground) stroke-(--color-accent)"
            strokeWidth="1"
          />
        )
      })}
      <g transform="translate(278 44)">
        <circle r="20" className="fill-(--color-card) stroke-(--color-border)" />
        <g transform={`rotate(${azimuth})`}>
          <path d="M0 -15 L5 5 L0 1 L-5 5 Z" className="fill-(--color-accent) stroke-(--color-accent-ink)" strokeWidth="1" strokeLinejoin="round" />
        </g>
      </g>
      <g className="stroke-(--color-muted-foreground)" strokeWidth="1.5" strokeLinecap="round">
        <line x1={sx - 4} y1={sy} x2={sx + run + 4} y2={sy} />
        <line
          x1={sx}
          y1={sy}
          x2={sx + run * Math.cos(tilt)}
          y2={sy - run * Math.sin(tilt)}
          className="stroke-(--color-accent-ink)"
          strokeWidth="3"
        />
      </g>
    </svg>
  )
}

export default defineBlock({
  type: "roofLayout",
  title: "Roof layout",
  agent: {
    whenToUse:
      "The drawn roof plan: one to four roof planes, each with its panels in rows and columns, the direction it faces and its tilt. The panel counts of all planes add up to the panel count shown in the equipment block, and with the panel watts they give the system size on the cover and the yearly production. Those are worked out from this block, so this is the one place the panel count and watts are written.",
    avoidWhen: "A photo of the house, or equipment details (use equipment).",
  },
  schema: z.object({
    title: z.string().min(1).max(80).optional().describe("A heading for the section; leave out for 'Roof layout'."),
    planes: z.array(plane).min(1).max(4),
    panelWatts: z
      .number()
      .int()
      .min(100)
      .max(1000)
      .describe("The rated power of one panel in watts; with the panel count it gives the system size on the cover."),
    note: z.string().min(1).max(400).optional().describe("One sentence on shading, obstacles or spacing."),
  }),
  fixtures: {
    typical: {
      planes: [
        { label: "South roof", panels: 12, columns: 4, orientation: "south", tilt: 35 },
        { label: "Garage", panels: 8, columns: 4, orientation: "west", tilt: 20 },
      ],
      panelWatts: 420,
      note: "The chimney shades the top left corner of the garage roof in winter; the panels keep clear of it.",
    },
    minimal: { planes: [{ label: "Roof", panels: 6, columns: 3, orientation: "south", tilt: 30 }], panelWatts: 400 },
    extreme: {
      title: "The roof plan for the main house, the garage, the barn and the garden office",
      planes: [
        { label: "Main house south-facing roof above the extension", panels: 60, columns: 12, orientation: "south-west", tilt: 60 },
        { label: "Unbreakablelabelwithoutanyspacesatalltoseehowitwraps", panels: 59, columns: 1, orientation: "north-east", tilt: 0 },
        { label: "Barn", panels: 7, columns: 3, orientation: "east", tilt: 15 },
        { label: "Garden office", panels: 1, columns: 12, orientation: "north-west", tilt: 45 },
      ],
      panelWatts: 1000,
      note: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer, then a long sentence about every obstacle on every roof.",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 300 },
  Render({ data, edit }) {
    const total = panelTotal(data.planes)
    const setPlane = (index: number, patch: Partial<Plane>) =>
      edit?.set({ planes: data.planes.map((item, i) => (i === index ? { ...item, ...patch } : item)) })

    return (
      <section className="flex flex-col gap-5">
        <div data-assemble="1" className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 font-(family-name:--font-display) text-[26px] font-semibold leading-[1.15] wrap-anywhere">
            {data.title || edit ? (
              <span data-field="title" {...editOnly(data.title)}>
                {edit ? edit.text("title", { placeholder: "Heading (optional)" }) : data.title}
              </span>
            ) : (
              "Roof layout"
            )}
          </h2>
          <p className="m-0 font-(family-name:--font-sans) text-[15px] text-(--color-muted-foreground) wrap-anywhere">
            <span>{formatNumber(total)} {total === 1 ? "panel" : "panels"}</span>
            <span data-field="panelWatts">
              {" · "}
              {formatNumber((total * data.panelWatts) / 1000, 1)} kW at {formatNumber(data.panelWatts)} W each
            </span>
          </p>
          {edit ? (
            <p className="m-0 font-(family-name:--font-sans) text-[13px] text-(--color-muted-foreground)">
              Watts per panel:{" "}
              <NumberInput label="Watts per panel" value={data.panelWatts} onValue={(value) => value !== undefined && value >= 100 && edit.set({ panelWatts: Math.min(1000, value) })} />
            </p>
          ) : null}
        </div>
        <ul data-assemble="2" className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-6 p-0">
          {data.planes.map((item, index) => (
            <li key={index} className="flex min-w-0 flex-col gap-2">
              <PlaneDrawing item={item} />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="m-0 font-(family-name:--font-display) text-[18px] font-semibold leading-[1.25] wrap-anywhere">
                  {edit ? (
                    <TextInput label={`Roof plane ${index + 1} name`} value={item.label} onValue={(label) => label && setPlane(index, { label })} />
                  ) : (
                    item.label
                  )}
                </p>
                {edit ? (
                  <p className={`${labelClass} m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-(--color-muted-foreground)`}>
                    <NumberInput label="Panels" value={item.panels} onValue={(v) => v !== undefined && v >= 1 && setPlane(index, { panels: Math.min(60, v) })} />
                    panels in
                    <NumberInput label="Panels per row" value={item.columns} onValue={(v) => v !== undefined && v >= 1 && setPlane(index, { columns: Math.min(12, v) })} />
                    columns
                    <SelectInput<Orientation> label="Orientation" value={item.orientation} options={ORIENTATIONS} format={orientationLabel} onValue={(orientation) => setPlane(index, { orientation })} />
                    <NumberInput label="Tilt in degrees" value={item.tilt} onValue={(v) => v !== undefined && v >= 0 && setPlane(index, { tilt: Math.min(60, v) })} />°
                  </p>
                ) : (
                  <p className={`${labelClass} m-0 text-(--color-muted-foreground) wrap-anywhere`}>
                    {formatNumber(item.panels)} {item.panels === 1 ? "panel" : "panels"} · {formatNumber(rowsOf(item))}{" "}
                    {rowsOf(item) === 1 ? "row" : "rows"} × {formatNumber(item.columns)} · {orientationLabel(item.orientation)} · {formatNumber(item.tilt)}° tilt
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {data.note || edit ? (
          <p data-assemble="3" data-field="note" {...editOnly(data.note)} className="m-0 font-(family-name:--font-document) text-[17px] leading-[1.5] wrap-anywhere">
            {edit ? edit.text("note", { placeholder: "A note on shading or obstacles (optional)", multiline: true }) : data.note}
          </p>
        ) : null}
      </section>
    )
  },
})
