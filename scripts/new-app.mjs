#!/usr/bin/env node
// pnpm new:app <name>: a new Collarbone app in apps/<name>, ready for its own blocks.
//
// The thin scaffold (route files, pages, layout, Next and Vercel config, the server seam) is copied from
// apps/travel, so the two never drift. The app's own part is generated as a starting point: the config,
// the theme, one example block and a scripted demo for the mock model. Nothing travel-specific is copied.

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const SOURCE = join(ROOT, "apps/travel")

const name = process.argv[2]
if (!name || !/^[a-z][a-z0-9-]{1,30}$/.test(name)) {
  console.error("Usage: pnpm new:app <name>   (lowercase letters, digits and dashes, for example: solar)")
  process.exit(1)
}
const target = join(ROOT, "apps", name)
if (existsSync(target)) {
  console.error(`apps/${name} already exists.`)
  process.exit(1)
}
const title = name.replace(/(^|-)([a-z])/g, (_, dash, letter) => (dash ? " " : "") + letter.toUpperCase())
const script = `${name}-demo`

/** Files every app has, identical to the travel app's. */
const SCAFFOLD = [
  "app/api",
  "app/d",
  "app/w",
  "app/page.tsx",
  "app/layout.tsx",
  "app/globals.css",
  "app/icon.svg",
  "collarbone.server.ts",
  "next.config.ts",
  "postcss.config.mjs",
  "tsconfig.json",
  "vercel.json",
]

for (const path of SCAFFOLD) {
  cpSync(join(SOURCE, path), join(target, path), { recursive: true })
}

const write = (path, text) => {
  mkdirSync(dirname(join(target, path)), { recursive: true })
  writeFileSync(join(target, path), text)
}

const travelPackage = JSON.parse(readFileSync(join(SOURCE, "package.json"), "utf8"))
write(
  "package.json",
  JSON.stringify(
    {
      ...travelPackage,
      name,
      scripts: Object.fromEntries(Object.entries(travelPackage.scripts).filter(([key]) => key !== "test:e2e")),
      devDependencies: Object.fromEntries(
        Object.entries(travelPackage.devDependencies).filter(([key]) => key !== "@playwright/test"),
      ),
    },
    null,
    2,
  ) + "\n",
)

write(
  ".env.example",
  readFileSync(join(SOURCE, ".env.example"), "utf8")
    .replaceAll("mock:travel-demo", `mock:${script}`)
    .replaceAll("codex:connect travel", `codex:connect ${name}`),
)

write(
  "instrumentation.ts",
  `// Runs once per server process: installs the app and the model registry for the durable agent's steps,
// registers the scripted demo (AGENT_MODEL=mock:${script}) and starts the Workflow world, which resumes
// the runs a restart interrupted.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const [{ installCollarbone }, { default: app }, { getWorld }] = await Promise.all([
    import("@collarbone/skeleton/agent"),
    import("./collarbone.config"),
    import("workflow/runtime"),
    import("./mock/${script}"),
  ])
  installCollarbone(app)
  const world = await getWorld()
  await world.start?.()
}
`,
)

write(
  "collarbone.config.ts",
  `import { defineApp } from "@collarbone/skeleton/blocks"

import callout from "./blocks/callout"

export default defineApp({
  name: "${title}",
  tagline: "Documents you write together with an agent.",
  agent: {
    role: "You are an assistant who drafts a document together with the person.",
    instructions: [
      "Write the document from top to bottom in small batches: 1 to 4 blocks per write_blocks call.",
      "Keep the chat short: one line before you start writing, one or two lines when you finish.",
      "Blocks the person edited are theirs: read the document before you change one, and never rewrite it unasked.",
    ].join("\\n"),
    starters: ["Draft a one-page summary with a short introduction and one callout."],
  },
  blocks: [callout],
})
`,
)

write(
  "theme.css",
  `/*
 * ${title} theme: document roles and fonts only (docs/architecture.md section 10). The layout imports it after
 * the skeleton tokens. Never touch the --color-work-* tokens.
 */

:root .doc-scope,
:root .cb-doc {
  --color-heading: var(--color-foreground);
}
`,
)

write(
  "blocks/callout.tsx",
  `import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

// An example block: replace it with your own (docs/adding-a-block.md).
export default defineBlock({
  type: "callout",
  title: "Callout",
  agent: {
    whenToUse: "One short point the reader must not miss.",
    avoidWhen: "Ordinary prose (write a paragraph).",
  },
  schema: z.object({
    text: z.string().min(1).max(600),
    title: z.string().min(1).max(80).optional(),
  }),
  fixtures: {
    typical: { title: "Before you start", text: "Read the whole document once before you change anything." },
    minimal: { text: "One short point." },
    extreme: {
      title: "A title that goes on for quite a while, to see how it wraps on a phone",
      text: "Averyveryverylongwordwithoutanyspacesthatmustwrapinsteadofoverflowingthecontainer. ".repeat(4).trim(),
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 88 },
  Render({ data, edit }) {
    return (
      <aside className="flex flex-col gap-2 rounded-[11px] border border-(--color-border) bg-(--color-card) px-6 py-5">
        {data.title || edit ? (
          <p data-field="title" className="m-0 font-(family-name:--font-display) text-[19px] font-semibold wrap-anywhere">
            {edit ? edit.text("title", { placeholder: "Title (optional)" }) : data.title}
          </p>
        ) : null}
        <p className="m-0 font-(family-name:--font-sans) text-[15px] leading-[1.55] wrap-anywhere">
          {edit ? edit.text("text", { placeholder: "Write the point", multiline: true }) : data.text}
        </p>
      </aside>
    )
  },
})
`,
)

write(
  `mock/${script}.ts`,
  `// The scripted demo (AGENT_MODEL=mock:${script}): runs the app with no API key. Turn i answers the i-th message.
import { defineMockScript, type MockContext } from "@collarbone/skeleton/testing"

const lastId = ({ outline }: MockContext) => outline.at(-1)?.id ?? null

export default defineMockScript("${script}", [
  [
    { say: "Here is a first draft." },
    {
      tool: "write_blocks",
      input: (ctx: MockContext) => ({
        after: lastId(ctx),
        blocks: [
          { type: "heading", text: "A first draft", level: 1 },
          { type: "paragraph", text: "This paragraph was written by the scripted model." },
          { type: "callout", title: "Next step", text: "Replace the example block with your own blocks." },
        ],
      }),
    },
    { say: "Done: a heading, a paragraph and a callout." },
  ],
])
`,
)

console.log(`Created apps/${name}. Next:
  pnpm install
  AGENT_MODEL=mock:${script} pnpm --filter ${name} exec next dev -p 3200
Then replace blocks/callout.tsx with your blocks (docs/adding-a-block.md), set the fonts in app/layout.tsx,
write theme.css, and run pnpm typecheck, pnpm test:blocks and pnpm test:pdf.`)
