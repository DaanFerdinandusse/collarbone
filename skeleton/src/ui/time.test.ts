import { describe, expect, it } from "vitest"
import { relativeTime } from "./time"

const now = new Date(2026, 10, 23, 15, 0, 0)
const ago = (ms: number) => new Date(now.getTime() - ms)

describe("relativeTime", () => {
  it("speaks in minutes and hours today", () => {
    expect(relativeTime(ago(20_000), now)).toBe("Just now")
    expect(relativeTime(ago(12 * 60_000), now)).toBe("12 min ago")
    expect(relativeTime(ago(3 * 3_600_000), now)).toBe("3 h ago")
  })

  it("says Yesterday, then a weekday, then a date", () => {
    expect(relativeTime(new Date(2026, 10, 22, 23, 30), now)).toBe("Yesterday")
    expect(relativeTime(new Date(2026, 10, 19, 9, 0), now)).toBe("Thu")
    expect(relativeTime(new Date(2026, 2, 4, 9, 0), now)).toBe("4 Mar")
    expect(relativeTime(new Date(2025, 2, 4, 9, 0), now)).toBe("4 Mar 2025")
  })

  it("accepts ISO strings and ignores garbage", () => {
    expect(relativeTime(ago(5 * 60_000).toISOString(), now)).toBe("5 min ago")
    expect(relativeTime("not a date", now)).toBe("")
  })
})
