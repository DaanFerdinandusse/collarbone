import { defineConfig } from "vitest/config"

// Unit and property tests for the whole workspace. Browser block contract tests
// (skeleton/src/blocks/contract), PDF tests and e2e run through their own scripts.
export default defineConfig({
  test: {
    environment: "node",
    include: ["skeleton/src/**/*.test.{ts,tsx}", "apps/*/**/*.test.{ts,tsx}"],
    exclude: [
      "**/node_modules/**",
      "**/.next/**",
      "apps/*/e2e/**",
      "skeleton/src/blocks/contract/**",
      "skeleton/src/print/**/*.pdf.test.{ts,tsx}",
    ],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
