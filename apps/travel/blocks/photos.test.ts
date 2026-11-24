import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, test } from "vitest"

import { PHOTOS } from "./photos"

const dir = join(import.meta.dirname, "../public/photos")

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.readUInt16BE(0)).toBe(0xffd8)
  let offset = 2
  while (offset < bytes.length) {
    const marker = bytes.readUInt16BE(offset)
    const length = bytes.readUInt16BE(offset + 2)
    if (marker >= 0xffc0 && marker <= 0xffc3) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    }
    offset += 2 + length
  }
  throw new Error("no start-of-frame marker")
}

describe("photo library", () => {
  test("the manifest and the files on disk match one to one", () => {
    const files = readdirSync(dir).filter((name) => !name.startsWith("."))
    expect(files.sort()).toEqual(PHOTOS.map((photo) => `${photo.id}.jpg`).sort())
    expect(new Set(PHOTOS.map((photo) => photo.id)).size).toBe(PHOTOS.length)
  })

  test.each(PHOTOS.map((photo) => [photo.id, photo] as const))(
    "%s is a JPEG under 300 kB with the stated aspect",
    (id, photo) => {
      expect(photo.src).toBe(`/photos/${id}.jpg`)
      const path = join(dir, `${id}.jpg`)
      expect(statSync(path).size).toBeLessThan(300_000)
      const { width, height } = jpegSize(readFileSync(path))
      expect(Math.max(width, height)).toBeGreaterThanOrEqual(1280)
      expect(Math.abs(width / height - photo.aspect)).toBeLessThan(0.02)
      expect(photo.alt.length).toBeGreaterThan(10)
      expect(photo.tags.length).toBeGreaterThan(0)
    },
  )
})
