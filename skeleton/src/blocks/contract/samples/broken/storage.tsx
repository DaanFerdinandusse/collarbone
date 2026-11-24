// Broken on purpose (block-contract property 1): the title transform is not idempotent for long titles, so a
// title longer than 50 characters grows every time it is stored and parsed again. The fixtures are short, so
// the registry accepts the block; only generated data finds the bug.
import { z } from "zod"

import { defineBlock } from "../../../define-block"

export default defineBlock({
  type: "brokenStorage",
  title: "Broken storage",
  agent: { whenToUse: "Never; a broken sample for the contract kit's own tests." },
  schema: z.object({
    title: z
      .string()
      .min(1)
      .max(200)
      .transform((title) => (title.length > 50 ? `${title} (long)` : title)),
  }),
  fixtures: { typical: { title: "Short title" }, minimal: { title: "A" }, extreme: { title: "Fifty characters is where this title would grow." } },
  Render({ data }) {
    return <p data-field="title">{data.title}</p>
  },
})
