import { describe, expect, it } from "vitest"
import {
  chatPercent,
  clampDockWidth,
  DEFAULT_DOCK_RATIO,
  dockWidthForKey,
  dockWidthFromPointer,
  dockWidthFromRatio,
  KEY_STEP,
} from "./dock-size"

describe("clampDockWidth", () => {
  it("keeps the dock at 20% or more of the row", () => {
    expect(clampDockWidth(50, 1000)).toBe(200)
  })

  it("keeps the chat at 20% or more of the row", () => {
    expect(clampDockWidth(950, 1000)).toBe(800)
  })

  it("leaves a width inside the bounds alone (rounded)", () => {
    expect(clampDockWidth(512.4, 1000)).toBe(512)
  })

  it("never returns a width wider than the row, at any row width", () => {
    for (const row of [1, 120, 1024, 1440, 3840]) {
      for (const width of [-500, 0, row / 2, row, row * 3]) {
        const result = clampDockWidth(width, row)
        expect(result).toBeGreaterThanOrEqual(Math.round(row * 0.2))
        expect(result).toBeLessThanOrEqual(Math.round(row * 0.8))
      }
    }
  })

  it("falls back to the default share for a non-finite width", () => {
    expect(clampDockWidth(Number.NaN, 1000)).toBe(1000 * DEFAULT_DOCK_RATIO)
  })

  it("returns 0 for a row that has not been measured", () => {
    expect(clampDockWidth(400, 0)).toBe(0)
  })
})

describe("dockWidthFromRatio", () => {
  it("uses the stored ratio", () => {
    expect(dockWidthFromRatio(0.5, 1200)).toBe(600)
  })

  it("uses the default for a missing or broken ratio", () => {
    const expected = Math.round(1200 * DEFAULT_DOCK_RATIO)
    expect(dockWidthFromRatio(null, 1200)).toBe(expected)
    expect(dockWidthFromRatio(1.5, 1200)).toBe(expected)
    expect(dockWidthFromRatio(Number.NaN, 1200)).toBe(expected)
  })

  it("re-clamps a ratio stored on another screen", () => {
    expect(dockWidthFromRatio(0.95, 1000)).toBe(800)
  })
})

describe("dockWidthFromPointer", () => {
  it("measures from the pointer to the row's right edge", () => {
    expect(dockWidthFromPointer(600, 1440, 1440)).toBe(840)
  })

  it("clamps a pointer dragged past either edge", () => {
    expect(dockWidthFromPointer(-40, 1440, 1440)).toBe(1152)
    expect(dockWidthFromPointer(1500, 1440, 1440)).toBe(288)
  })
})

describe("dockWidthForKey", () => {
  it("moves the handle left (wider dock) and right (narrower dock)", () => {
    expect(dockWidthForKey("ArrowLeft", 500, 1000)).toBe(500 + KEY_STEP)
    expect(dockWidthForKey("ArrowRight", 500, 1000)).toBe(500 - KEY_STEP)
    expect(dockWidthForKey("ArrowLeft", 500, 1000, true)).toBe(500 + KEY_STEP * 4)
  })

  it("jumps to the bounds on Home and End", () => {
    expect(dockWidthForKey("Home", 500, 1000)).toBe(800)
    expect(dockWidthForKey("End", 500, 1000)).toBe(200)
  })

  it("ignores other keys", () => {
    expect(dockWidthForKey("Enter", 500, 1000)).toBeNull()
  })
})

describe("chatPercent", () => {
  it("reports the chat's share of the row", () => {
    expect(chatPercent(600, 1000)).toBe(40)
  })
})
