// What the kits test: every app under apps/* (or the one named by APP), each with its registry and the
// stylesheet its pages really load, plus the skeleton's own sample blocks.

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import type { AppConfig } from "../define-app"
import { createRegistry, type Registry } from "../registry"
import cardSample from "./samples/card"
import statsSample from "./samples/stat-strip"
import tableSample from "./samples/table"

export interface Target {
  name: string
  registry: Registry
  /** Everything the read and print pages load, in page order. */
  css: string
}

const here = dirname(fileURLToPath(import.meta.url))
export const SKELETON_SRC = resolve(here, "../..")
export const REPO_ROOT = resolve(SKELETON_SRC, "../..")
const APPS_DIR = join(REPO_ROOT, "apps")

const read = (file: string): string => (existsSync(file) ? readFileSync(file, "utf8") : "")

/** The skeleton's own styles, in the order a page loads them after the app's global CSS. */
export function documentCss(): string {
  return [read(join(SKELETON_SRC, "print/document.css")), read(join(SKELETON_SRC, "print/print.css"))].join("\n")
}

export const printCss = (): string => read(join(SKELETON_SRC, "print/print.css"))

/** App names under apps/*, or just APP (also COLLARBONE_APP) when set. */
export function appNames(): string[] {
  const only = process.env.APP ?? process.env.COLLARBONE_APP
  const all = readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(APPS_DIR, entry.name, "collarbone.config.ts")))
    .map((entry) => entry.name)
  if (!only) return all
  if (!all.includes(only)) throw new Error(`APP=${only}: no apps/${only}/collarbone.config.ts (apps: ${all.join(", ")})`)
  return [only]
}

/** Runs a CSS file through the app's own PostCSS config (Tailwind), resolving plugins from the app. */
async function compileWithApp(appDir: string, file: string): Promise<string> {
  const source = read(file)
  const configFile = ["postcss.config.mjs", "postcss.config.js"].map((name) => join(appDir, name)).find(existsSync)
  if (!configFile) return source
  const config = (await import(/* @vite-ignore */ pathToFileURL(configFile).href)).default as {
    plugins?: Record<string, object>
  }
  const appRequire = createRequire(join(appDir, "package.json"))
  const load = async (name: string) => (await import(/* @vite-ignore */ pathToFileURL(appRequire.resolve(name)).href)).default
  const postcss = await load("postcss")
  const plugins = await Promise.all(Object.entries(config.plugins ?? {}).map(async ([name, options]) => (await load(name))(options)))
  const result = await postcss(plugins).process(source, { from: file })
  return result.css as string
}

function cssFilesIn(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".css"))
    .sort()
    .map((name) => join(dir, name))
}

/**
 * The app's page styles: skeleton tokens, the app's global CSS through its PostCSS (Tailwind) config, its
 * theme.css, any CSS next to its blocks, then the document and print stylesheets.
 */
export async function appCss(appDir: string): Promise<string> {
  const globals = join(appDir, "app/globals.css")
  return [
    read(join(SKELETON_SRC, "ui/tokens.css")),
    existsSync(globals) ? await compileWithApp(appDir, globals) : "",
    read(join(appDir, "theme.css")),
    ...cssFilesIn(join(appDir, "blocks")).map(read),
    documentCss(),
  ].join("\n")
}

export async function appTargets(): Promise<Target[]> {
  return Promise.all(
    appNames().map(async (name) => {
      const appDir = join(APPS_DIR, name)
      const config = (await import(/* @vite-ignore */ join(appDir, "collarbone.config.ts"))).default as AppConfig
      if (!config?.registry) throw new Error(`apps/${name}/collarbone.config.ts must export default defineApp(...)`)
      return { name, registry: config.registry, css: await appCss(appDir) }
    }),
  )
}

export const SAMPLE_BLOCKS = [cardSample, tableSample, statsSample]

/** A target from block definitions and their CSS, for the kit's own tests. */
export function blocksTarget(name: string, blocks: Parameters<typeof createRegistry>[0], css = ""): Target {
  return {
    name,
    registry: createRegistry(blocks),
    css: [read(join(SKELETON_SRC, "ui/tokens.css")), css, documentCss()].join("\n"),
  }
}

export function samplesTarget(): Target {
  return blocksTarget("samples", SAMPLE_BLOCKS, read(join(here, "samples/samples.css")))
}
