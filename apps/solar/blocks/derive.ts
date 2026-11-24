// Numbers that follow from other blocks. The blocks call these in their render; nothing here is ever stored.
// The document arrives as `{ blocks: [{ id, type, data }] }`; `data` is what the block's schema produced, but it is
// read defensively here because a half-written or hand-edited block must never break another block's render.

interface DocLike {
  blocks?: readonly { type: string; data: unknown }[]
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
const finite = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined)

/** The data of the first block of a type, or undefined. */
export function firstOf(doc: DocLike | undefined, type: string): Record<string, unknown> | undefined {
  return record(doc?.blocks?.find((block) => block.type === type)?.data)
}

export interface Roof {
  /** Panels on all roof planes together. */
  panels: number
  /** Rated power of one panel, in watts. */
  panelWatts?: number
}

/** The panel count and panel power, from the roof layout. */
export function roofOf(doc: DocLike | undefined): Roof | undefined {
  const roof = firstOf(doc, "roofLayout")
  if (!roof || !Array.isArray(roof.planes)) return undefined
  const panels = roof.planes.reduce<number>((sum, plane) => sum + (finite(record(plane)?.panels) ?? 0), 0)
  return { panels, panelWatts: finite(roof.panelWatts) }
}

/** System size in kW: panels times watts divided by 1000, unrounded. Undefined without a roof layout or panel watts. */
export function systemKwOf(doc: DocLike | undefined): number | undefined {
  const roof = roofOf(doc)
  if (!roof || roof.panelWatts === undefined) return undefined
  return (roof.panels * roof.panelWatts) / 1000
}

/** How the year is spread over the months, in percent, January to December (northern Europe). Adds up to 100. */
export const SEASON = [2.5, 4.5, 8, 11, 13.5, 14, 14.5, 12.5, 9.5, 5.5, 2.8, 1.7] as const

export interface Production {
  /** kWh for January to December; they add up to `total` exactly. */
  months: number[]
  /** Yearly production in kWh. */
  total: number
}

/** Yearly production: system kW times the production block's kWh per kW, spread over the months by the season. */
export function productionOf(doc: DocLike | undefined): Production {
  const kw = systemKwOf(doc) ?? 0
  const yieldPerKw = finite(firstOf(doc, "production")?.kwhPerKw) ?? 0
  const total = Math.round(kw * yieldPerKw)
  const months: number[] = SEASON.map((share) => Math.round((total * share) / 100))
  // Rounding each month can leave a few kWh over or under; the sunniest month absorbs it so the chart adds up.
  const peak = months.indexOf(Math.max(...months))
  months[peak] = (months[peak] ?? 0) + (total - months.reduce((sum, value) => sum + value, 0))
  return { months, total }
}

/** What the system saves in the first year: yearly production times the price per kWh (times the share used at home). */
export function yearlySavingOf(doc: DocLike | undefined, pricePerKwh: number, selfUsePercent = 100): number {
  return Math.round((productionOf(doc).total * pricePerKwh * selfUsePercent) / 100)
}

/** The system cost, from the payback block. */
export function costOf(doc: DocLike | undefined): number | undefined {
  return finite(firstOf(doc, "payback")?.cost)
}

/** The monthly amount of a loan of `principal` over `years` at `ratePercent` a year (monthly interest). */
export function loanMonthly(principal: number, years: number, ratePercent = 0): number {
  const n = years * 12
  const r = ratePercent / 100 / 12
  const amount = r === 0 ? principal / n : (principal * r) / (1 - (1 + r) ** -n)
  return Math.round(amount)
}
