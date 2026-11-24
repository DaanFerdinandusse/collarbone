// Vitest global setup for `pnpm test:blocks` and `pnpm test:pdf`: one Chromium for every test file.
import type { TestProject } from "vitest/node"

import { launchBrowser } from "../../print/pdf"

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const browser = await launchBrowser()
  project.provide("collarboneBrowser", browser.wsEndpoint())
  return async () => {
    await browser.close()
  }
}
