// HTML to PDF with headless Chromium (puppeteer-core). On Vercel: @sparticuz/chromium. Locally: PDF_CHROME_PATH
// or an installed Chrome. One browser per warm process; one page per PDF.

import { existsSync } from "node:fs"

import puppeteer, { type Browser, type Page } from "puppeteer-core"

/** No Chromium could be found or started; the PDF route answers 503 with this message. */
export class PdfUnavailableError extends Error {
  override name = "PdfUnavailableError"
}

export type PdfSource = { url: string; headers?: Record<string, string> } | { html: string }

/** Waiting for fonts and images never takes longer than this; the PDF then prints with what has loaded. */
const SETTLE_CAP_MS = 20_000
const NAVIGATION_TIMEOUT_MS = 30_000

const LOCAL_CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
]

const onServerless = (): boolean => Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)

/** PDF_CHROME_PATH, else the first installed Chrome or Chromium; null when there is none. */
export function findLocalChrome(): string | null {
  const configured = process.env.PDF_CHROME_PATH
  if (configured) return configured
  return LOCAL_CHROME_PATHS.find((path) => existsSync(path)) ?? null
}

export async function launchBrowser(): Promise<Browser> {
  const configured = process.env.PDF_CHROME_PATH
  if (!configured && onServerless()) {
    const chromium = (await import("@sparticuz/chromium")).default
    return puppeteer.launch({
      args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
      executablePath: await chromium.executablePath(),
      headless: "shell",
    })
  }
  const executablePath = findLocalChrome()
  if (!executablePath) {
    throw new PdfUnavailableError(
      "No Chrome found for PDF export. Install Google Chrome or set PDF_CHROME_PATH to a Chrome or Chromium binary.",
    )
  }
  try {
    return await puppeteer.launch({ executablePath, headless: true, args: ["--font-render-hinting=none"] })
  } catch (error) {
    throw new PdfUnavailableError(`Chrome at ${executablePath} did not start: ${(error as Error).message}`)
  }
}

const BROWSER_KEY = Symbol.for("collarbone.pdfBrowser")
type BrowserSlot = { [BROWSER_KEY]?: Promise<Browser> }

/** The browser of this warm process, launched on first use and again after it disconnects. */
export function getPdfBrowser(): Promise<Browser> {
  const slot = globalThis as BrowserSlot
  const current = slot[BROWSER_KEY]
  if (current) return current
  const launching = launchBrowser().then((browser) => {
    browser.once("disconnected", () => {
      if (slot[BROWSER_KEY] === launching) delete slot[BROWSER_KEY]
    })
    return browser
  })
  launching.catch(() => {
    if (slot[BROWSER_KEY] === launching) delete slot[BROWSER_KEY]
  })
  slot[BROWSER_KEY] = launching
  return launching
}

/** Loads every image eagerly and waits for images and fonts, at most `capMs`. */
export async function settlePage(page: Page, capMs = SETTLE_CAP_MS): Promise<void> {
  await page.evaluate(async (cap: number) => {
    const images = Array.from(document.images)
    for (const image of images) image.loading = "eager"
    const loaded = Promise.all(images.map((image) => image.decode().catch(() => undefined)))
      .then(() => document.fonts.ready)
      .then(() => undefined)
    await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, cap))])
  }, capMs)
}

/** Prints the page as it is: print media, backgrounds on, paper size and margins from the @page rule. */
export async function printToPdf(page: Page): Promise<Uint8Array> {
  return page.pdf({ printBackground: true, preferCSSPageSize: true, timeout: NAVIGATION_TIMEOUT_MS })
}

/** Loads the source in a fresh page of the shared browser, waits for fonts and images, and prints it. */
export async function renderPdf(source: PdfSource): Promise<Uint8Array> {
  // A context per PDF: its own window (a background tab is hidden and stops loading images) and no shared
  // cookies or cache between documents.
  const context = await (await getPdfBrowser()).createBrowserContext()
  const page = await context.newPage()
  try {
    await page.emulateMediaType("print")
    if ("url" in source) {
      if (source.headers) await page.setExtraHTTPHeaders(source.headers)
      const response = await page.goto(source.url, { waitUntil: "networkidle0", timeout: NAVIGATION_TIMEOUT_MS })
      if (response && !response.ok()) throw new Error(`The print page answered ${response.status()} (${source.url})`)
    } else {
      await page.setContent(source.html, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT_MS })
    }
    await settlePage(page)
    return await printToPdf(page)
  } finally {
    await context.close().catch(() => undefined)
  }
}
