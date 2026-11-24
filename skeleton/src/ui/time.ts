const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** A short, calm age for a list row: "Just now", "12 min ago", "3 h ago", "Yesterday", "Mon", "4 Mar". */
export function relativeTime(when: Date | string, now: Date): string {
  const date = typeof when === "string" ? new Date(when) : when
  const time = date.getTime()
  if (Number.isNaN(time)) return ""
  const age = now.getTime() - time
  if (age < MINUTE) return "Just now"
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`
  if (age < DAY && date.getDate() === now.getDate()) return `${Math.floor(age / HOUR)} h ago`
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate()) {
    return "Yesterday"
  }
  if (age < 6 * DAY) return date.toLocaleDateString("en-GB", { weekday: "short" })
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" })
}
