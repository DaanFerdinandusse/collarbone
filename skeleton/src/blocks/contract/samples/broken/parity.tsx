// Broken on purpose (block-contract property 4): the subtitle is hidden on narrow containers, so mobile shows
// less than desktop.
import { z } from "zod"

import { defineBlock } from "../../../define-block"

export default defineBlock({
  type: "brokenParity",
  title: "Broken parity",
  agent: { whenToUse: "Never; a broken sample for the contract kit's own tests." },
  schema: z.object({ title: z.string().min(1).max(200), subtitle: z.string().min(1).max(200) }),
  fixtures: {
    typical: { title: "Lisbon", subtitle: "Three days by the river" },
    minimal: { title: "A", subtitle: "B" },
    extreme: { title: "Porto", subtitle: "Wine cellars across the bridge" },
  },
  Render({ data }) {
    return (
      <div className="broken-parity">
        <style>{"@container doc (max-width: 560px) { .broken-parity__sub { display: none } }"}</style>
        <h3 data-field="title">{data.title}</h3>
        <p className="broken-parity__sub" data-field="subtitle">
          {data.subtitle}
        </p>
      </div>
    )
  },
})
