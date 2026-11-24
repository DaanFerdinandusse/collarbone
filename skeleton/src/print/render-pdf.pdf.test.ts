// renderPdf as the PDF route uses it: a page loaded over HTTP (here a tiny local server), fonts and images
// awaited, printed with the paper of print.css.
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, expect, test } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { pageHtml } from "../blocks/contract/browser"
import { TEST_IMAGE } from "../blocks/contract/png"
import { samplesTarget } from "../blocks/contract/targets"
import { pageBoxes, pageTexts } from "../testing/pdf"
import { DocumentView } from "./document-view"
import { mmToPt } from "./page-geometry"
import { getPdfBrowser, renderPdf } from "./pdf"
import { printGeometry } from "./pdf-run"

const target = samplesTarget()
const card = target.registry.definition("sampleCard")!.fixtures.typical
let server: Server
let origin: string
let imageRequests = 0

const printPage = () =>
  renderToStaticMarkup(
    createElement(DocumentView, {
      doc: { blocks: [{ id: "b0", type: "sampleCard", data: { ...card, image: { src: `${origin}/photo.png`, alt: "Roofs" } }, v: 1, by: "agent" }] },
      registry: target.registry,
      mode: "print",
    }),
  )

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === "/photo.png") {
      imageRequests += 1
      return void response.writeHead(200, { "content-type": "image/png" }).end(TEST_IMAGE)
    }
    if (request.url === "/d/doc1/print") {
      const view = printPage()
      return void response.writeHead(200, { "content-type": "text/html" }).end(pageHtml(target.css, `<main class="cb-print-page">${view}</main>`))
    }
    response.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await (await getPdfBrowser()).close()
  await new Promise((resolve) => server.close(resolve))
})

test("prints a page served over HTTP with its image, on the paper of print.css", async () => {
  const pdf = await renderPdf({ url: `${origin}/d/doc1/print` })
  const geometry = printGeometry()
  expect(pageBoxes(pdf)).toEqual([{ width: expect.closeTo(mmToPt(geometry.widthMm), 0), height: expect.closeTo(mmToPt(geometry.heightMm), 0) }])
  expect(pageTexts(pdf)[0]).toContain("Miradouro da Senhora do Monte")
  expect(imageRequests).toBe(1)
})

test("fails loudly when the print page is not there", async () => {
  await expect(renderPdf({ url: `${origin}/d/missing/print` })).rejects.toThrow(/answered 404/)
})

test("prints HTML directly", async () => {
  const pdf = await renderPdf({ html: pageHtml(target.css, `<main class="cb-print-page"><article class="cb-doc"><p>Hello PDF</p></article></main>`) })
  expect(pageTexts(pdf)[0]).toContain("Hello PDF")
})
