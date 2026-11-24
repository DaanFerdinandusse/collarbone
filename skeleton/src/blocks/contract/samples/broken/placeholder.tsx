// Broken on purpose (block-contract property 3): an empty note still gets its labelled seat, filled with the
// editor's placeholder text.
import { z } from "zod"

import { defineBlock } from "../../../define-block"

export default defineBlock({
  type: "brokenPlaceholder",
  title: "Broken placeholder",
  agent: { whenToUse: "Never; a broken sample for the contract kit's own tests." },
  schema: z.object({ title: z.string().min(1).max(200), note: z.string().max(300).optional() }),
  fixtures: {
    typical: { title: "Lisbon", note: "Bring a jacket." },
    minimal: { title: "A", note: "B" },
    extreme: { title: "Porto", note: "Trains every hour." },
  },
  Render({ data, edit }) {
    return (
      <div>
        <h3 data-field="title">{data.title}</h3>
        <p className="broken-note" data-field="note">
          Note: {edit ? edit.text("note", { placeholder: "Add a note" }) : data.note || "Add a note"}
        </p>
      </div>
    )
  },
})
