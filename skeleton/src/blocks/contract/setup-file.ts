// Runs in every test file of `pnpm test:blocks` and `pnpm test:pdf`: a worker that keeps its connection to the
// shared browser open cannot exit.
import { afterAll } from "vitest"

import { releaseTestBrowser } from "./browser"

afterAll(releaseTestBrowser)
