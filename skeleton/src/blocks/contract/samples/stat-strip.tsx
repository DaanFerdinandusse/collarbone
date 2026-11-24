// Sample block for the contract kit's own tests: a row of big numbers that wraps to two columns on a phone.
import { z } from "zod"

import { defineBlock } from "../../define-block"

export default defineBlock({
  type: "sampleStats",
  title: "Stat strip",
  agent: { whenToUse: "Two to four key numbers about the whole document." },
  schema: z.object({
    title: z.string().max(80).optional(),
    stats: z
      .array(z.object({ value: z.string().min(1).max(24), label: z.string().max(40) }))
      .min(1)
      .max(4),
  }),
  fixtures: {
    typical: {
      title: "At a glance",
      stats: [
        { value: "4", label: "Days" },
        { value: "3", label: "Nights" },
        { value: "€ 1,840", label: "Total" },
      ],
    },
    minimal: { stats: [{ value: "1", label: "" }] },
    extreme: {
      title: "Reiseübersicht-Gesamtzusammenfassung-Kennzahlen-Panoramastrecke",
      stats: [
        { value: "€ 1.234.567,89", label: "Gesamtkosten-inklusive-Steuern" },
        { value: "365", label: "Übernachtungen" },
        { value: "12.345 km", label: "Strecke" },
        { value: "48", label: "Aktivitäten-und-Ausflüge-insgesamt" },
      ],
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 96 },
  Render({ data }) {
    return (
      <div className="sample-stats">
        {data.title ? (
          <p className="sample-stats__title" data-field="title">
            {data.title}
          </p>
        ) : null}
        <div className="sample-stats__row">
          {data.stats.map((stat, index) => (
            <div className="sample-stats__item" key={index}>
              <p className="sample-stats__value">{stat.value}</p>
              {stat.label ? (
                <p className="sample-stats__label" data-field={`stats.${index}.label`}>
                  {stat.label}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    )
  },
})
