// A browser smoke test for any app built on the skeleton, with the app's own scripted demo
// (AGENT_MODEL=mock:<app>-demo), so it needs no key. It starts the app itself on a fresh data folder.
//
//   pnpm test:smoke                 # every app under apps/
//   pnpm test:smoke quote solar     # the named apps
//
// For each app: the home page loads; a new document opens; the demo turn streams the document in and
// leaves no ghost behind; every block type of the app is in the document and rendered; the Mobile
// view does not scroll sideways; the PDF view shows pages and the PDF route returns a PDF; the read
// page shows the document; nothing was logged as an error in the browser.
// Each check prints PASS or FAIL; the exit code is the number of failures.

import { spawn, type ChildProcess } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import { join, resolve } from "node:path"

import type { Page } from "puppeteer-core"

import type { Doc } from "../doc/types"
import { launchBrowser } from "../print/pdf"

const ROOT = resolve(import.meta.dirname, "../../..")
const BASE_PORT = 3610
const TEXT_TYPES = new Set(["paragraph", "heading", "bullet", "numbered", "quote", "divider"])

let failures = 0
function check(name: string, ok: boolean, detail?: unknown): void {
  if (!ok) failures += 1
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : ` -- ${JSON.stringify(detail)?.slice(0, 500)}`}`)
}
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

function appNames(): string[] {
  const all = readdirSync(join(ROOT, "apps"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(ROOT, "apps", entry.name, "collarbone.config.ts")))
    .map((entry) => entry.name)
  const asked = process.argv.slice(2).filter((arg) => !arg.startsWith("-"))
  for (const name of asked) if (!all.includes(name)) throw new Error(`There is no app "${name}". Apps: ${all.join(", ")}.`)
  return asked.length > 0 ? asked : all
}

async function startApp(app: string, port: number): Promise<ChildProcess> {
  const dir = join(ROOT, "apps", app)
  const data = join(dir, ".collarbone", "smoke")
  rmSync(data, { recursive: true, force: true })
  mkdirSync(data, { recursive: true })
  const server = spawn("npx", ["next", "dev", "-p", String(port)], {
    cwd: dir,
    env: { ...process.env, AGENT_MODEL: `mock:${app}-demo`, COLLARBONE_PGLITE_DIR: join(data, "pg"), WORKFLOW_LOCAL_DATA_DIR: join(data, "workflow") },
    detached: true,
    stdio: ["ignore", "ignore", "ignore"],
  })
  for (let i = 0; i < 240; i++) {
    const response = await fetch(`http://localhost:${port}/`).catch(() => null)
    if (response?.ok) return server
    await sleep(500)
  }
  stop(server)
  throw new Error(`${app}: the server did not come up on port ${port}.`)
}

function stop(server: ChildProcess): void {
  if (server.pid) {
    try {
      process.kill(-server.pid, "SIGKILL")
    } catch {
      // Already gone.
    }
  }
}

async function waitFor<T>(what: () => Promise<T | null | false | undefined>, ms: number): Promise<T | null> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    const value = await what().catch(() => null)
    if (value) return value
    await sleep(300)
  }
  return null
}

async function smoke(app: string, port: number, page: Page): Promise<void> {
  const base = `http://localhost:${port}`
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error" && !/\/_next\/|hmr|favicon|Download the React DevTools/.test(message.text())) errors.push(message.text().slice(0, 200))
  })
  page.on("pageerror", (error) => errors.push(String(error).slice(0, 200)))

  await page.goto(base, { waitUntil: "networkidle2" })
  const newDocument = await waitFor(() => page.$("button[type=submit]"), 30_000)
  check(`${app}: the home page offers a new document`, newDocument !== null)
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle2", timeout: 120_000 }), newDocument?.click()])
  const docId = page.url().split("/w/")[1]
  check(`${app}: a new document opens in the workspace`, Boolean(docId), page.url())
  if (!docId) return

  const composer = await waitFor(() => page.$("textarea"), 60_000)
  await composer?.type("Write the demo document.")
  await page.keyboard.press("Enter")
  const sawGhost = await waitFor(() => page.$(".cb-editor .cb-editor-ghost"), 60_000)
  check(`${app}: blocks appear as ghosts while the agent writes`, sawGhost !== null)
  const idle = await waitFor(() => page.$('button[aria-label="Send"]'), 240_000)
  check(`${app}: the demo turn finishes`, idle !== null)
  await sleep(1500)

  const doc = ((await (await fetch(`${base}/api/docs/${docId}`)).json()) as { doc: Doc }).doc
  const types = [...new Set(doc.blocks.map((block) => block.type))]
  check(`${app}: the document has blocks`, doc.blocks.length >= 5, doc.blocks.length)
  const ghosts = await page.$$eval(".cb-editor .cb-editor-ghost", (nodes) => nodes.length)
  check(`${app}: no ghost is left behind`, ghosts === 0, ghosts)
  const custom = types.filter((type) => !TEXT_TYPES.has(type))
  const rendered = await page.$$eval(".cb-editor .cb-custom[data-block-type]", (nodes) => [...new Set(nodes.map((node) => node.getAttribute("data-block-type")))])
  check(`${app}: every custom block in the document is rendered in the editor`, custom.length > 0 && custom.every((type) => rendered.includes(type)), { custom, rendered })
  const empty = await page.$$eval(".cb-editor .cb-custom[data-block-type]", (nodes) =>
    nodes
      .filter((node) => (node as HTMLElement).innerText.trim() === "" && !node.querySelector("img, svg, input, textarea, select"))
      .map((node) => node.getAttribute("data-block-type")),
  )
  check(`${app}: no custom block renders empty`, empty.length === 0, empty)

  const view = async (name: string) => {
    const buttons = await page.$$('[role="group"][aria-label="Document view"] button')
    for (const button of buttons) {
      if ((await button.evaluate((node) => node.getAttribute("aria-label") ?? node.textContent ?? "")).includes(name)) return button.click()
    }
    throw new Error(`No ${name} view button.`)
  }
  await view("Mobile")
  await sleep(1500)
  // The widest overhang of each block past the document's own width, by block type.
  const sideways = await page.$$eval(".cb-editor", (editors) =>
    editors.flatMap((editor) => {
      const limit = editor.getBoundingClientRect().left + editor.clientWidth
      const worst = new Map<string, number>()
      for (const block of editor.querySelectorAll(".bn-block-outer")) {
        const type = block.querySelector("[data-block-type]")?.getAttribute("data-block-type") ?? block.querySelector("[data-content-type]")?.getAttribute("data-content-type") ?? "block"
        let over = 0
        for (const node of block.querySelectorAll("*")) over = Math.max(over, Math.round(node.getBoundingClientRect().right - limit))
        if (over > 1) worst.set(type, Math.max(worst.get(type) ?? 0, over))
      }
      const extra = editor.scrollWidth - editor.clientWidth
      return extra > 1 || worst.size > 0 ? [{ scrollsBy: extra, blocks: Object.fromEntries(worst) }] : []
    }),
  )
  check(`${app}: the Mobile view does not scroll sideways`, sideways.length === 0, sideways)

  await view("PDF")
  const canvas = await waitFor(() => page.$('canvas[aria-label*="page 1 of"]'), 120_000)
  check(`${app}: the PDF view shows pages`, canvas !== null)
  const pdf = await fetch(`${base}/api/docs/${docId}/pdf`)
  const bytes = new Uint8Array(await pdf.arrayBuffer())
  const header = new TextDecoder().decode(bytes.slice(0, 5))
  check(`${app}: the PDF route returns a PDF`, pdf.ok && header === "%PDF-" && bytes.length > 5_000, { status: pdf.status, header, bytes: bytes.length })

  const read = await fetch(`${base}/d/${docId}`)
  const html = await read.text()
  const shown = custom.filter((type) => html.includes(`data-block-type="${type}"`))
  check(`${app}: the read page shows every custom block`, read.ok && shown.length === custom.length, { status: read.status, missing: custom.filter((type) => !shown.includes(type)) })
  check(`${app}: the browser logged no errors`, errors.length === 0, errors.slice(0, 3))
}

async function main(): Promise<void> {
  const apps = appNames()
  const browser = await launchBrowser()
  try {
    for (const [index, app] of apps.entries()) {
      const port = BASE_PORT + index
      console.log(`\n${app} (port ${port}, mock:${app}-demo)`)
      let server: ChildProcess | undefined
      const page = await (await browser.createBrowserContext()).newPage()
      await page.setViewport({ width: 1440, height: 900 })
      try {
        server = await startApp(app, port)
        await smoke(app, port, page)
      } catch (error) {
        check(`${app}: the smoke run completes`, false, String(error))
      } finally {
        await page.close().catch(() => {})
        if (server) stop(server)
        rmSync(join(ROOT, "apps", app, ".collarbone", "smoke"), { recursive: true, force: true })
      }
    }
  } finally {
    await browser.close()
  }
  console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`)
  process.exit(failures)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
