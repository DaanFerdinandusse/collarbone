// A small registry for the document tests: the built-in text blocks plus two custom blocks.
import { z } from "zod"

import { createRegistry } from "../../blocks/registry"
import { defineBlock } from "../../blocks/define-block"

export const stayBlock = defineBlock({
  type: "stay",
  title: "Stay",
  agent: { whenToUse: "One hotel for one or more nights." },
  schema: z.object({
    name: z.string().min(1).max(200),
    nights: z.number().int().min(1).max(60),
    note: z.string().optional(),
  }),
  fixtures: {
    typical: { name: "Hotel Alfama", nights: 3, note: "Ask for a room facing the river." },
    minimal: { name: "H", nights: 1 },
    extreme: { name: "Pousada ".repeat(20).trim(), nights: 60, note: "x".repeat(500) },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 120 },
  Render: () => null,
})

export const tipBlock = defineBlock({
  type: "tip",
  title: "Tip",
  agent: { whenToUse: "A short practical tip.", avoidWhen: "Anything longer than two sentences." },
  schema: z.object({
    text: z.string().min(1),
    tags: z.array(z.string().min(1)).max(3).default([]),
  }),
  fixtures: {
    typical: { text: "Buy a Viva Viagem card.", tags: ["transport"] },
    minimal: { text: "Go early." },
    extreme: { text: "w".repeat(300), tags: ["a", "b", "c"] },
  },
  Render: () => null,
})

export const testRegistry = createRegistry([stayBlock, tipBlock])
