import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

import { appAlias } from "./skeleton/src/blocks/contract/vite-app-alias.ts"

// `pnpm test:pdf`: real PDFs from the print renderer, read back with mupdf, over every app (or APP=<name>).
export default defineConfig({
  plugins: [appAlias(fileURLToPath(new URL("./apps", import.meta.url)))],
  css: { modules: { generateScopedName: "[local]" } },
  test: {
    environment: "node",
    include: ["skeleton/src/print/**/*.pdf.test.{ts,tsx}"],
    globalSetup: ["skeleton/src/blocks/contract/global-setup.ts"],
    setupFiles: ["skeleton/src/blocks/contract/setup-file.ts"],
    css: { include: [/\.module\.css$/] },
    testTimeout: 600_000,
    hookTimeout: 120_000,
  },
})
