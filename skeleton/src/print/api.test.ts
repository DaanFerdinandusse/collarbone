import { readFileSync } from "node:fs"
import { join } from "node:path"

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

import { defineApp } from "../blocks/define-app"
import { createPgliteDb, createDocStore, type PgliteDb } from "../db"
import { contentBox, pageGeometry } from "./page-geometry"
import { PdfUnavailableError } from "./pdf"

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock("../db", async (original) => ({ ...(await original<typeof import("../db")>()), getDb: async () => state.db }))
const renderPdf = vi.hoisted(() => vi.fn<(source: { url: string }) => Promise<Uint8Array>>())
vi.mock("./pdf", async (original) => ({ ...(await original<typeof import("./pdf")>()), renderPdf }))

const { createPrintApi, pdfFileName } = await import("./api")

const app = defineApp({ name: "Test", agent: { role: "r", instructions: "i" }, blocks: [] })
let db: PgliteDb
let docId: string

beforeAll(async () => {
  db = await createPgliteDb()
  state.db = db
  docId = (await createDocStore({ db, registry: app.registry }).createDoc({ title: "Lisbon, 4 días" })).id
})

afterAll(async () => {
  await db.$client.close()
})

beforeEach(() => {
  renderPdf.mockReset()
})

const get = (id: string, query = "") =>
  createPrintApi(app).routes.pdf.GET(new Request(`http://localhost:3000/api/docs/${id}/pdf${query}`), {
    params: Promise.resolve({ docId: id }),
  })

describe("the PDF route", () => {
  test("prints the app's own print page and names the file after the title", async () => {
    renderPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]))
    const response = await get(docId)
    expect(renderPdf).toHaveBeenCalledWith({ url: `http://localhost:3000/d/${docId}/print` })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/pdf")
    expect(response.headers.get("content-disposition")).toBe(
      `inline; filename="lisbon-4-dias.pdf"; filename*=UTF-8''Lisbon%2C%204%20d%C3%ADas.pdf`,
    )
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]))
  })

  test("?download=1 sends it as an attachment", async () => {
    renderPdf.mockResolvedValue(new Uint8Array([1]))
    expect((await get(docId, "?download=1")).headers.get("content-disposition")).toMatch(/^attachment; /)
  })

  test("404 for a document that does not exist, without starting Chrome", async () => {
    expect((await get("nope")).status).toBe(404)
    expect(renderPdf).not.toHaveBeenCalled()
  })

  test("503 with the reason when there is no Chrome", async () => {
    renderPdf.mockRejectedValue(new PdfUnavailableError("No Chrome found for PDF export."))
    const response = await get(docId)
    expect(response.status).toBe(503)
    expect(await response.text()).toBe("No Chrome found for PDF export.")
  })
})

describe("pdfFileName", () => {
  test("slugs the title and never returns an empty name", () => {
    expect(pdfFileName("Porto & the Douro: 3 days")).toBe("porto-the-douro-3-days.pdf")
    expect(pdfFileName("  ")).toBe("document.pdf")
    expect(pdfFileName("東京")).toBe("document.pdf")
  })
})

describe("pageGeometry", () => {
  test("reads the paper and margins of print.css", () => {
    const geometry = pageGeometry(readFileSync(join(import.meta.dirname, "print.css"), "utf8"))
    expect(geometry).toEqual({ widthMm: 210, heightMm: 297, margin: { top: 14, right: 14, bottom: 16, left: 14 } })
    expect(Math.round(contentBox(geometry).width)).toBe(688)
  })

  test("follows a switch to Letter, landscape and other units", () => {
    expect(pageGeometry("@page { size: letter landscape; margin: 0.5in 1cm }")).toEqual({
      widthMm: 279.4,
      heightMm: 215.9,
      margin: { top: 12.7, right: 10, bottom: 12.7, left: 10 },
    })
  })
})
