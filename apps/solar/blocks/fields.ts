// Field shapes, formatters and the solar arithmetic shared by the solar blocks. Not a block: it registers nothing.
// Money, dates and angles are stored plainly and formatted only here.

import { z } from "zod"

export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .describe("An ISO 4217 currency code, for example EUR.")

export const isoDate = z.iso.date().describe("A date as YYYY-MM-DD.")

const LOCALE = "en-GB"

export function formatMoney(amount: number, currency: string): string {
  const whole = Number.isInteger(amount)
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(amount)
}

export const formatNumber = (value: number, digits = 0): string =>
  new Intl.NumberFormat(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)

/** "16 March 2027". A calendar day, formatted in UTC so no time zone shifts it. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  )
}

/** Edit mode: marks the seat of an empty optional field so the editor shows it only while the person works there. */
export function editOnly(value: unknown): { "data-edit-only"?: "" } {
  const blank = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)
  return blank ? { "data-edit-only": "" } : {}
}

/** Small uppercase label used across the blocks. */
export const labelClass =
  "font-(family-name:--font-mono) text-[10.5px] font-medium uppercase leading-[1.3] tracking-[0.16em]"

// ---------------------------------------------------------------------------------------------------------------
// Roof

export const ORIENTATIONS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const
export type Orientation = (typeof ORIENTATIONS)[number]

const AZIMUTH: Record<Orientation, number> = {
  north: 0,
  "north-east": 45,
  east: 90,
  "south-east": 135,
  south: 180,
  "south-west": 225,
  west: 270,
  "north-west": 315,
}
export const azimuthOf = (o: Orientation): number => AZIMUTH[o]
export const orientationLabel = (o: Orientation): string => o.charAt(0).toUpperCase() + o.slice(1)

export interface Plane {
  panels: number
  columns: number
}
export const panelTotal = (planes: readonly Plane[]): number => planes.reduce((sum, plane) => sum + plane.panels, 0)
export const rowsOf = (plane: Plane): number => Math.ceil(plane.panels / plane.columns)

// ---------------------------------------------------------------------------------------------------------------
// Payback

export const PAYBACK_YEARS = 25

export interface PaybackModel {
  /** Cumulative position at the end of year 0..25; year 0 is minus the cost. */
  cumulative: number[]
  /** Years until the cumulative position reaches zero (fractional), or null when it does not within 25 years. */
  years: number | null
}

/** Saving in year i is saving * (1 + rise)^(i - 1); the cumulative position starts at minus the cost. */
export function paybackModel(cost: number, yearlySaving: number, risePercent = 0): PaybackModel {
  const cumulative = [-cost]
  let years: number | null = null
  for (let year = 1; year <= PAYBACK_YEARS; year++) {
    const saving = yearlySaving * (1 + risePercent / 100) ** (year - 1)
    const previous = cumulative[year - 1] ?? -cost
    const next = previous + saving
    cumulative.push(next)
    if (years === null && next >= 0) years = year - 1 + (saving > 0 ? -previous / saving : 0)
  }
  return { cumulative, years }
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const
