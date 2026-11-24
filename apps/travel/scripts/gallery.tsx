// Block gallery: renders every travel block, fixture and mode to static HTML with the skeleton tokens, the
// document stylesheet and the travel theme, opens it in headless Chromium at 1024 px and 390 px container
// widths, takes screenshots and reports horizontal overflow. It needs no Next server.
//
//   node_modules/.bin/tsx apps/travel/scripts/gallery.tsx [out-dir]     (from the repository root)
//
// Writes <out-dir>/*.html and *.png (default: <tmp>/collarbone-travel-gallery) and prints the paths.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import tailwind from "@tailwindcss/postcss"
import { chromium, type Page } from "@playwright/test"
import postcss from "postcss"
import { Fragment, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import type { BlockEdit, RenderMode, TextFieldOptions } from "@collarbone/skeleton/blocks"
import app from "../collarbone.config"

const here = dirname(fileURLToPath(import.meta.url))
const appDir = resolve(here, "..")
const repo = resolve(appDir, "../..")
const outDir = resolve(process.argv[2] ?? join(tmpdir(), "collarbone-travel-gallery"))
const ORIGIN = "http://gallery.test"

const WIDTHS = { desktop: 1024, mobile: 390 } as const
/** A4 width minus 2 x 14 mm margins, at 96 dpi: the print page's content box. */
const PRINT_WIDTH = 688
const SLICE = 1100

type Item = { type: string } & Record<string, unknown>
interface Doc {
  blocks: { id: string; type: string; data: unknown }[]
}

// --- rendering -------------------------------------------------------------------------------------

/** Stands in for the editor's edit seam: a dotted field showing the value or its placeholder. */
function fakeEdit<T>(data: T): BlockEdit<T> {
  return {
    set: () => undefined,
    text(field, options?: TextFieldOptions) {
      const value = (data as Record<string, unknown>)[field]
      const empty = typeof value !== "string" || value === ""
      return (
        <span data-fake-edit className={empty ? "gallery-placeholder" : undefined}>
          {empty ? (options?.placeholder ?? field) : value}
        </span>
      )
    },
  }
}

function renderBlock(type: string, input: unknown, mode: RenderMode | "edit"): ReactNode {
  const entry = app.registry.entry(type)
  const parsed = app.registry.validate(type, input)
  if (!entry || !parsed.ok) throw new Error(`${type}: ${parsed.ok ? "unknown type" : parsed.message}`)
  if (entry.kind === "text") return <TextBlock type={type} data={parsed.data} />
  const definition = entry.definition!
  const data = parsed.data as Record<string, unknown>
  const content =
    mode === "edit" ? definition.Render({ data, mode, edit: fakeEdit(data), doc: { blocks: [] } }) : definition.Render({ data, mode, doc: { blocks: [] } })
  const classes = ["cb-block", "cb-custom"]
  if (entry.pdf.keepTogether) classes.push("cb-keep-together")
  if (entry.pdf.keepWithNext) classes.push("cb-keep-with-next")
  return (
    <div className={classes.join(" ")} data-block-type={type}>
      {content}
    </div>
  )
}

function TextBlock({ type, data }: { type: string; data: unknown }) {
  const text = ((data as { text?: { text?: string }[] }).text ?? []).map((part) => part.text ?? "").join("")
  return (
    <div className="cb-block cb-text">
      {type === "heading" ? <h2 className="cb-h cb-h2">{text}</h2> : <p className="cb-p">{text}</p>}
    </div>
  )
}

// --- the demo document from the mock script ---------------------------------------------------------

async function demoDocument(): Promise<Doc | null> {
  try {
    const script = (await import("../mock/travel-demo")).default
    const doc: Doc = { blocks: [] }
    for (const step of script.turns[0]) {
      if (!("tool" in step) || step.tool !== "write_blocks") continue
      const outline = doc.blocks.map((block, index) => ({
        id: block.id,
        type: block.type,
        v: 1,
        by: "agent" as const,
        text: "",
        data: block.data,
        index,
      }))
      const input = (typeof step.input === "function" ? step.input({ outline, note: null }) : step.input) as {
        blocks: Item[]
      }
      for (const item of input.blocks) {
        const { type, data } = app.registry.itemToBlock(item)
        doc.blocks.push({ id: `b${doc.blocks.length}`, type, data })
      }
    }
    return doc
  } catch (error) {
    console.warn(`[gallery] demo document skipped: ${(error as Error).message}`)
    return null
  }
}

// --- pages -------------------------------------------------------------------------------------------

function page(title: string, width: number, body: ReactNode, mode: RenderMode | "edit" = "read"): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Hanken+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,500&display=block">
<link rel="stylesheet" href="${ORIGIN}/gallery.css"></head>
<body><main class="gallery-frame" style="width:${width}px">${renderToStaticMarkup(
    <article className="cb-doc doc-scope" data-mode={mode === "edit" ? "read" : mode}>
      {body}
    </article>,
  )}</main></body></html>`
}

function fixturesBody(mode: RenderMode | "edit", names: readonly string[]): ReactNode {
  return app.registry.entries
    .filter((entry) => entry.kind === "custom")
    .map((entry) => (
      <section key={entry.type} data-shot={entry.type} className="gallery-section">
        {names.map((name) => {
          const fixture = (entry.definition!.fixtures as Record<string, unknown>)[name]
          return (
            <div key={name} className="gallery-case">
              <p className="gallery-label">
                {entry.type} · {name} · {mode}
              </p>
              {renderBlock(entry.type, fixture, mode)}
            </div>
          )
        })}
      </section>
    ))
}

function documentBody(doc: Doc, mode: RenderMode | "edit"): ReactNode {
  return doc.blocks.map((block) => <Fragment key={block.id}>{renderBlock(block.type, block.data, mode)}</Fragment>)
}

// --- css ---------------------------------------------------------------------------------------------

async function buildCss(): Promise<string> {
  const read = (path: string) => readFileSync(join(repo, path), "utf8")
  const tokens = existsSync(join(repo, "skeleton/src/ui/tokens.css")) ? read("skeleton/src/ui/tokens.css") : ""
  const documentCss = existsSync(join(repo, "skeleton/src/print/document.css"))
    ? read("skeleton/src/print/document.css")
    : ""
  const printCss = existsSync(join(repo, "skeleton/src/print/print.css")) ? read("skeleton/src/print/print.css") : ""
  const source = `@import "tailwindcss" source(none);
@source "${join(appDir, "blocks")}";
@source "${join(appDir, "scripts")}";
${tokens}
${documentCss}
${printCss}
${readFileSync(join(appDir, "theme.css"), "utf8")}
:root {
  --font-display-face: "Playfair Display";
  --font-sans-face: "Hanken Grotesk";
  --font-mono-face: "IBM Plex Mono";
  --font-document-face: "Cormorant Garamond";
}
body { margin: 0; padding: 32px; background: var(--color-background); }
.gallery-frame { box-sizing: border-box; margin: 0 auto; padding: var(--doc-page-pad, 60px) 0; background: var(--color-background); }
.gallery-frame > .cb-doc { padding: 0 calc(var(--doc-page-pad, 60px) / 2); }
.gallery-frame .cb-doc > [data-block-type="dayHeader"] { margin-top: var(--doc-group-gap, 48px); }
.gallery-section { padding: 24px 0; border-bottom: 1px dashed var(--color-border); }
.gallery-case + .gallery-case { margin-top: 40px; }
.gallery-label { margin: 0 0 10px; font: 500 10px/1 var(--font-mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-work-accent-ink); }
.gallery-placeholder { color: var(--color-faint); }
[data-fake-edit] { border-bottom: 1px dotted var(--color-border); }
`
  const result = await postcss([tailwind({ base: appDir })]).process(source, { from: join(appDir, "gallery.css") })
  return result.css
}

// --- browser -----------------------------------------------------------------------------------------

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".css": "text/css",
  ".html": "text/html",
}

async function serve(page: Page, files: Map<string, string>): Promise<void> {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname
    const inline = files.get(path)
    if (inline !== undefined) return route.fulfill({ body: inline, contentType: TYPES[extname(path)] ?? "text/plain" })
    const file = join(appDir, "public", path)
    if (existsSync(file)) return route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(path)] })
    return route.fulfill({ status: 404, body: "" })
  })
  // Example URLs in the extreme fixtures do not exist: answer them with nothing instead of waiting.
  await page.route("https://images.example.com/**", (route) => route.fulfill({ status: 404, body: "" }))
}

/** Elements that stick out of the frame on the right, or scroll sideways. */
async function overflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const frame = document.querySelector(".cb-doc") as HTMLElement
    const right = frame.getBoundingClientRect().right + 0.5
    const found: string[] = []
    for (const el of Array.from(frame.querySelectorAll<HTMLElement>("*"))) {
      const rect = el.getBoundingClientRect()
      // Form fields scroll their own text by design; everything else must not scroll sideways.
      const field = el.matches("input, select, textarea")
      const scrolls = !field && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible"
      if (rect.right > right || scrolls) {
        const block = el.closest("[data-block-type]")?.getAttribute("data-block-type") ?? "?"
        found.push(
          `${block}: <${el.tagName.toLowerCase()} class="${el.className}"> right=${Math.round(rect.right)} frame=${Math.round(right)}`,
        )
      }
    }
    return found
  })
}

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true })
  const css = await buildCss()
  const doc = await demoDocument()
  const all = ["typical", "minimal", "extreme"] as const

  const pages: { name: string; html: string; shots: "sections" | "full" }[] = []
  for (const [label, width] of Object.entries(WIDTHS)) {
    pages.push({
      name: `fixtures-${label}`,
      html: page("Fixtures", width, fixturesBody("read", all)),
      shots: "sections",
    })
    pages.push({
      name: `edit-${label}`,
      html: page("Edit", width, fixturesBody("edit", ["typical", "minimal"]), "edit"),
      shots: "sections",
    })
    if (doc)
      pages.push({ name: `document-${label}`, html: page("Document", width, documentBody(doc, "read")), shots: "full" })
  }
  pages.push({
    name: "fixtures-print",
    html: page("Print", PRINT_WIDTH, fixturesBody("print", all), "print"),
    shots: "sections",
  })
  if (doc)
    pages.push({
      name: "document-print",
      html: page("Print", PRINT_WIDTH, documentBody(doc, "print"), "print"),
      shots: "full",
    })

  const files = new Map<string, string>([["/gallery.css", css]])
  for (const entry of pages) files.set(`/${entry.name}.html`, entry.html)

  // The installed Chrome (or PDF_CHROME_PATH), the same browser the PDF route uses locally.
  const browser = await chromium.launch(
    process.env.PDF_CHROME_PATH ? { executablePath: process.env.PDF_CHROME_PATH } : { channel: "chrome" },
  )
  const problems: string[] = []
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 })
    const tab = await context.newPage()
    await serve(tab, files)
    for (const entry of pages) {
      writeFileSync(join(outDir, `${entry.name}.html`), entry.html)
      await tab.emulateMedia({ media: entry.name.endsWith("print") ? "print" : "screen" })
      await tab.goto(`${ORIGIN}/${entry.name}.html`, { waitUntil: "networkidle" })
      await tab.evaluate(() => document.fonts.ready)
      for (const line of await overflow(tab)) problems.push(`${entry.name}: ${line}`)
      if (entry.shots === "full") {
        // In slices: one very tall image is too small to read.
        const height = await tab.evaluate(() => document.documentElement.scrollHeight)
        for (let top = 0, index = 1; top < height; top += SLICE, index++) {
          await tab.screenshot({
            path: join(outDir, `${entry.name}-${index}.png`),
            fullPage: true,
            clip: { x: 0, y: top, width: 1200, height: Math.min(SLICE, height - top) },
          })
        }
        if (entry.name === "document-print") {
          await tab.pdf({
            path: join(outDir, "document-print.pdf"),
            format: "A4",
            printBackground: true,
            margin: { top: "14mm", bottom: "14mm", left: "14mm", right: "14mm" },
          })
        }
      } else {
        for (const section of await tab.locator("[data-shot]").all()) {
          const type = await section.getAttribute("data-shot")
          await section.screenshot({ path: join(outDir, `${entry.name}-${type}.png`) })
        }
      }
    }
  } finally {
    await browser.close()
  }

  console.log(`gallery: ${outDir}`)
  if (problems.length > 0) {
    console.log(`overflow (${problems.length}):\n${problems.join("\n")}`)
    process.exitCode = 1
  } else {
    console.log("overflow: none")
  }
}

await main()
