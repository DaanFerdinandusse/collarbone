// Sample block for the contract kit's own tests: a card with an image and a long title, kept on one page.
import { z } from "zod"

import { defineBlock } from "../../define-block"

const imageSchema = z.object({
  src: z.string().url().max(2048),
  alt: z.string().max(300),
})

export default defineBlock({
  type: "sampleCard",
  title: "Card",
  agent: { whenToUse: "One place with a photo and a short description." },
  schema: z.object({
    title: z.string().min(1).max(200),
    kicker: z.string().max(80).optional(),
    image: imageSchema.optional(),
    body: z.string().max(2000).optional(),
    meta: z.array(z.string().min(1).max(80)).max(6).optional(),
  }),
  fixtures: {
    typical: {
      title: "Miradouro da Senhora do Monte",
      kicker: "Viewpoint",
      image: { src: "https://images.collarbone.test/lisbon-view.jpg", alt: "Red roofs below a hill" },
      body: "The highest viewpoint in the old town. Go at sunset, take the tram back down.",
      meta: ["Free", "30 min"],
    },
    minimal: { title: "Alfama" },
    extreme: {
      title: "Schlosshotel Kronberg (Hotel Friedrichshof) Kronberg im Taunus Donnersmarckstrasse-Panoramasuite-mit-Gartenzugang",
      kicker: "Rheinland-Pfalz-Weinstrassen-Erlebnisrundwanderweg",
      image: { src: "https://images.collarbone.test/very-wide.jpg", alt: "A very wide photo" },
      body: "Pneumonoultramicroscopicsilicovolcanoconiosis-Donaudampfschifffahrtsgesellschaftskapitaensmuetze ".repeat(6),
      meta: ["Mittwoch, 31. Dezember 2025", "Ganztägig", "Eintritt frei", "Barrierefrei", "Reservierung empfohlen", "Hunde erlaubt"],
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 320 },
  Render({ data, edit }) {
    return (
      <section className="sample-card">
        {data.image ? (
          <figure className="sample-card__media" data-field="image">
            {/* eslint-disable-next-line @next/next/no-img-element -- one render for screen and PDF: a plain img */}
            <img src={data.image.src} alt={data.image.alt} />
          </figure>
        ) : null}
        <div className="sample-card__text">
          {data.kicker ? (
            <p className="sample-card__kicker" data-field="kicker">
              {data.kicker}
            </p>
          ) : null}
          <h3 className="sample-card__title" data-field="title">
            {edit ? edit.text("title", { placeholder: "Name this place" }) : data.title}
          </h3>
          {data.body ? (
            <p className="sample-card__body" data-field="body">
              {data.body}
            </p>
          ) : null}
          {data.meta?.length ? (
            <ul className="sample-card__meta" data-field="meta">
              {data.meta.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
    )
  },
})
