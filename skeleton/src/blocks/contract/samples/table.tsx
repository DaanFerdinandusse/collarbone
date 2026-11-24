// Sample block for the contract kit's own tests: a table that can be taller than a page and splits between rows.
// The total is a body row on purpose: Chromium repeats a <tfoot> (and a <thead>) on every printed page.
import { z } from "zod"

import { defineBlock } from "../../define-block"

const row = z.object({
  label: z.string().min(1).max(200),
  value: z.string().min(1).max(80),
  note: z.string().max(300).optional(),
})

export default defineBlock({
  type: "sampleTable",
  title: "Table",
  agent: { whenToUse: "A list of priced items or facts, one per row." },
  schema: z.object({
    caption: z.string().max(120).optional(),
    rows: z.array(row).min(1).max(60),
    total: z.string().max(80).optional(),
  }),
  fixtures: {
    typical: {
      caption: "Costs",
      rows: [
        { label: "Hotel, 3 nights", value: "€ 540" },
        { label: "Tram day passes", value: "€ 26", note: "Two people" },
        { label: "Dinner at the market", value: "€ 70" },
      ],
      total: "€ 636",
    },
    minimal: { rows: [{ label: "Entry", value: "Free" }] },
    extreme: {
      caption: "Kostenaufstellung für die Unterkunft und sämtliche Nebenleistungen",
      rows: Array.from({ length: 60 }, (_, i) => ({
        label: `Position ${i + 1}: Übernachtung mit Frühstück im Doppelzimmer-Superior-mit-Meerblick-und-Balkon`,
        value: "€ 1.234.567,89",
        ...(i % 3 === 0 ? { note: "Inklusive Kurtaxe, Endreinigung und Bettwäsche" } : {}),
      })),
      total: "€ 74.074.073,40",
    },
  },
  pdf: { keepTogether: true, splitAt: "tr" },
  skeleton: { minHeight: 200 },
  Render({ data }) {
    return (
      <table className="sample-table">
        {data.caption ? <caption data-field="caption">{data.caption}</caption> : null}
        <tbody>
          {data.rows.map((item, index) => (
            <tr key={index}>
              <th scope="row">
                <span>{item.label}</span>
                {item.note ? <small data-field={`rows.${index}.note`}>{item.note}</small> : null}
              </th>
              <td>{item.value}</td>
            </tr>
          ))}
          {data.total ? (
            <tr className="sample-table__total" data-field="total">
              <th scope="row">Total</th>
              <td>{data.total}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    )
  },
})
