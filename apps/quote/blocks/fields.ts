// Field shapes and formatters shared by the quote blocks. Not a block: it registers nothing.
// Money is stored as plain numbers with a currency code; every computed amount is whole cents.

import { z } from "zod"

export const isoDate = z.iso.date().describe("A date as YYYY-MM-DD.")

export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .describe("An ISO 4217 currency code, for example EUR. The same code in every block of one quote.")

const LOCALE = "en-GB"

// toFixed(6) first, so 100.49999999999999 (1.005 * 100) rounds as the 100.5 it is meant to be.
const roundHalfUp = (value: number): number => Math.round(Number(value.toFixed(6)))

/** Whole cents of an amount, so sums never carry floating-point dust. */
export const cents = (amount: number): number => roundHalfUp(amount * 100)

export const fromCents = (value: number): number => value / 100

/** Quantity times unit price, rounded to cents. */
export const lineTotal = (quantity: number, unitPrice: number): number =>
  fromCents(roundHalfUp(quantity * unitPrice * 100))

/** Sum of amounts, each taken in whole cents, in currency units. */
export const sum = (amounts: readonly number[]): number =>
  fromCents(amounts.reduce((total, amount) => total + cents(amount), 0))

const lineItemRows = z.object({
  rows: z.array(z.object({ quantity: z.number(), unitPrice: z.number() })),
})

const materialLines = z.object({
  lines: z.array(z.object({ quantity: z.number(), unitPrice: z.number() })),
})

/**
 * The sum of every row of every lineItems block and every line of every materialsTable block in the document,
 * before VAT. A block whose data fails its parse adds nothing. Computed, never stored.
 */
export function subtotalOf(blocks: readonly { type: string; data: unknown }[] | undefined): number {
  const amounts = (blocks ?? []).flatMap((block) => {
    if (block.type === "lineItems") {
      const parsed = lineItemRows.safeParse(block.data)
      return parsed.success ? parsed.data.rows.map((item) => lineTotal(item.quantity, item.unitPrice)) : []
    }
    if (block.type === "materialsTable") {
      const parsed = materialLines.safeParse(block.data)
      return parsed.success ? parsed.data.lines.map((item) => lineTotal(item.quantity, item.unitPrice)) : []
    }
    return []
  })
  return sum(amounts)
}

/** A percentage of an amount, rounded to cents. */
export const percentOf = (amount: number, percent: number): number =>
  fromCents(roundHalfUp((cents(amount) * percent) / 100))

export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(amount)
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 }).format(value)
}

/** "12 March 2026". Dates are calendar days: format them in UTC so no time zone shifts the day. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  )
}

/** "Weeks 2 to 4" or "Week 3". */
export function formatWeeks(start: number, length: number): string {
  return length === 1 ? `Week ${start}` : `Weeks ${start} to ${start + length - 1}`
}
