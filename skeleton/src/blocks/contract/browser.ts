// The browser side of the test kits: one Chromium for the whole run (launched by the vitest global setup),
// pages that keep the app's stylesheet loaded and only swap the block markup.

import puppeteer, { type Browser, type Page } from "puppeteer-core"
import { inject } from "vitest"

import { launchBrowser } from "../../print/pdf"
import { MEASURE_SCRIPT, type FrameReport } from "./measure"
import { TEST_IMAGE } from "./png"

declare module "vitest" {
  export interface ProvidedContext {
    /** WebSocket endpoint of the browser the global setup launched. */
    collarboneBrowser: string
  }
}

let shared: Promise<Browser> | null = null

/** The run's browser; a test file started without the global setup launches its own. */
export function testBrowser(): Promise<Browser> {
  shared ??= (async () => {
    const endpoint = inject("collarboneBrowser")
    return endpoint ? puppeteer.connect({ browserWSEndpoint: endpoint }) : launchBrowser()
  })()
  return shared
}

/** Lets go of the run's browser at the end of a test file (it stays open for the other files). */
export async function releaseTestBrowser(): Promise<void> {
  if (!shared) return
  const browser = await shared
  shared = null
  if (inject("collarboneBrowser")) await browser.disconnect()
  else await browser.close()
}

/** Every image request gets the test PNG; every other network request fails fast. Tests never go online. */
export async function serveOffline(page: Page): Promise<void> {
  await page.setRequestInterception(true)
  page.on("request", (request) => {
    if (request.isInterceptResolutionHandled()) return
    const url = request.url()
    if (url.startsWith("data:") || url === "about:blank") return void request.continue()
    if (request.resourceType() === "image") {
      return void request.respond({ status: 200, contentType: "image/png", body: TEST_IMAGE })
    }
    void request.abort("blockedbyclient")
  })
}

export function pageHtml(css: string, body: string): string {
  const harness = "body{margin:0}.cb-frame{margin:0 0 40px}"
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}</style><style>${harness}</style></head><body>${body}</body></html>`
}

/**
 * A page in its own browser context, so in its own window. A background tab of a shared window is hidden, and
 * Chrome then stops loading its images, which stalls any test that waits for them.
 */
export async function openVisiblePage(): Promise<Page> {
  const context = await (await testBrowser()).createBrowserContext()
  return context.newPage()
}

export interface MeasurePage {
  /** Renders the markup once per width (each in its own document container) and measures every copy. */
  measure(html: string, widths: readonly number[]): Promise<FrameReport[]>
  close(): Promise<void>
}

export async function openMeasurePage(css: string, media: "screen" | "print"): Promise<MeasurePage> {
  const page = await openVisiblePage()
  await page.setViewport({ width: 1400, height: 1000 })
  await serveOffline(page)
  await page.emulateMediaType(media)
  await page.setContent(pageHtml(css, `<div id="cb-root"></div><script>${MEASURE_SCRIPT}</script>`), { waitUntil: "load" })
  return {
    measure: (html, widths) =>
      page.evaluate(`window.__cbMeasure(${JSON.stringify(html)}, ${JSON.stringify(widths)})`) as Promise<FrameReport[]>,
    close: () => page.browserContext().close(),
  }
}
