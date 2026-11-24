import { defineConfig } from "@playwright/test"

// End-to-end tests against the running app with the scripted model (AGENT_MODEL=mock:travel-demo), so
// they need no key. The server gets a fresh data folder (database and workflow runs) on every start.
// E2E_REUSE=1 attaches to a server already on port 3100 instead (keeps its data).
const PORT = 3100
const DATA = ".collarbone/e2e"

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 150_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Playwright's own browser builds are not installed here; the installed Google Chrome is.
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: {
    command:
      `rm -rf ${DATA} && mkdir -p ${DATA} && ` +
      `COLLARBONE_PGLITE_DIR=${DATA}/pg WORKFLOW_LOCAL_DATA_DIR=${DATA}/workflow AGENT_MODEL=mock:travel-demo ` +
      `exec pnpm exec next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: process.env.E2E_REUSE === "1",
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
})
