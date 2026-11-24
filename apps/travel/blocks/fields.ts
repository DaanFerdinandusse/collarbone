// Field shapes and formatters shared by the travel blocks. Not a block: it registers nothing.
// Money and dates are stored plainly (number + currency code, ISO dates) and formatted only here.

import { z } from "zod"

import { PHOTO_IDS } from "./photos"

export const isoDate = z.iso.date().describe("A date as YYYY-MM-DD.")

export const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .describe("A local time as HH:MM, 24-hour clock.")

export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .describe("An ISO 4217 currency code, for example EUR.")

export const money = z.object({
  amount: z.number().nonnegative().max(10_000_000),
  currency: currencyCode,
})
export type Money = z.output<typeof money>

export const photo = z
  .union([z.enum(PHOTO_IDS), z.url({ protocol: /^https?$/ })])
  .describe("A photo id from the photo library, or an absolute https URL of a photo.")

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

// Dates are calendar days, not instants: format them in UTC so no time zone shifts the day.
function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`)
}

/** "Thu 14 May" (short) or "Thursday 14 May 2027" (long). */
export function formatDate(iso: string, style: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: "UTC",
    weekday: style === "short" ? "short" : "long",
    day: "numeric",
    month: style === "short" ? "short" : "long",
    ...(style === "long" ? { year: "numeric" } : {}),
  }).format(utc(iso))
}

/** "14 – 19 May 2027", "28 May – 2 June 2027" or "30 Dec 2027 – 3 Jan 2028". */
export function formatDateRange(start: string, end: string): string {
  const from = utc(start)
  const to = utc(end)
  const fmt = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", ...options }).format(date)
  if (from.getUTCFullYear() !== to.getUTCFullYear()) {
    return `${fmt(from, { day: "numeric", month: "short", year: "numeric" })} – ${fmt(to, { day: "numeric", month: "short", year: "numeric" })}`
  }
  if (from.getUTCMonth() !== to.getUTCMonth()) {
    return `${fmt(from, { day: "numeric", month: "long" })} – ${fmt(to, { day: "numeric", month: "long", year: "numeric" })}`
  }
  return `${from.getUTCDate()} – ${fmt(to, { day: "numeric", month: "long", year: "numeric" })}`
}

/** "45 min", "2 h", "2 h 30 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}
