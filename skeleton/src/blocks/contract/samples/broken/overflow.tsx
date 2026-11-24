// Broken on purpose (block-contract property 2): the title never wraps, so a long title leaves the container.
import { z } from "zod"

import { defineBlock } from "../../../define-block"

export default defineBlock({
  type: "brokenOverflow",
  title: "Broken overflow",
  agent: { whenToUse: "Never; a broken sample for the contract kit's own tests." },
  schema: z.object({ title: z.string().min(1).max(200) }),
  fixtures: { typical: { title: "Lisbon" }, minimal: { title: "A" }, extreme: { title: "Porto" } },
  Render({ data }) {
    return (
      <h3 className="broken-title" data-field="title" style={{ whiteSpace: "nowrap" }}>
        {data.title}
      </h3>
    )
  },
})
