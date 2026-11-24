import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

import { appAlias } from "./skeleton/src/blocks/contract/vite-app-alias.ts"

// `pnpm test:blocks`: the block contract kit in a real browser, over every app (or APP=<name>).
export default defineConfig({
  plugins: [appAlias(fileURLToPath(new URL("./apps", import.meta.url)))],
  css: { modules: { generateScopedName: "[local]" } },
  test: {
    environment: "node",
    include: ["skeleton/src/blocks/contract/**/*.test.{ts,tsx}"],
    globalSetup: ["skeleton/src/blocks/contract/global-setup.ts"],
    setupFiles: ["skeleton/src/blocks/contract/setup-file.ts"],
    css: { include: [/\.module\.css$/] },
    testTimeout: 300_000,
    hookTimeout: 120_000,
  },
})
