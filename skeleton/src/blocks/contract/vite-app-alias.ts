// Resolves an app's "@/..." imports (its tsconfig path alias) when the kits import apps/<app>/ files in vitest.
import { join, sep } from "node:path"

import type { Plugin } from "vitest/config"

export function appAlias(appsDir: string): Plugin {
  const prefix = appsDir.endsWith(sep) ? appsDir : appsDir + sep
  return {
    name: "collarbone-app-alias",
    enforce: "pre",
    resolveId(source, importer) {
      if (!source.startsWith("@/") || !importer?.startsWith(prefix)) return null
      const app = importer.slice(prefix.length).split(sep)[0]
      return this.resolve(join(prefix, app, source.slice(2)), importer, { skipSelf: true })
    },
  }
}
