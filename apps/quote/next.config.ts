import type { NextConfig } from "next"
import { withWorkflow } from "workflow/next"

const nextConfig: NextConfig = {
  // Keeps next dev from writing an AGENTS.md into the app folder.
  agentRules: false,
  // No dev badge over the composer: the app is recorded and reviewed in dev.
  devIndicators: false,
  // PGlite loads its wasm and data files from its own package folder at runtime,
  // and the PDF route launches Chromium; none of them survive bundling.
  serverExternalPackages: ["@electric-sql/pglite", "puppeteer-core", "@sparticuz/chromium"],
}

// withWorkflow compiles "use workflow" / "use step" (also inside @collarbone/skeleton)
// and serves the flow routes under /.well-known/workflow/v1.
export default withWorkflow(nextConfig)
