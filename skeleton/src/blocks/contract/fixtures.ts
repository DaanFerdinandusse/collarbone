// Fixtures of every registered block: a custom block's own, and these for the built-in text blocks.

import type { TextBlockType } from "../../doc/text"
import type { BlockEntry } from "../registry"

const LONG_WORD = "Donaudampfschifffahrtsgesellschaftskapitaensmuetzenabzeichenherstellungsbetriebsleitung"

const marked = [
  { type: "text", text: "Breakfast is at ", styles: {} },
  { type: "text", text: "eight", styles: { bold: true } },
  { type: "text", text: ", the ", styles: {} },
  { type: "link", href: "https://example.com/menu", content: [{ type: "text", text: "menu", styles: { italic: true } }] },
  { type: "text", text: " changes daily.", styles: {} },
]

const prose =
  "The old town is best on foot: start at the castle before the tour groups arrive, walk down through the " +
  "alleys to the river and take the tram back up when your legs give out. "

export const TEXT_FIXTURES: Record<TextBlockType, Record<string, unknown>> = {
  paragraph: {
    typical: { text: marked },
    minimal: { text: "Ok." },
    extreme: { text: `${prose.repeat(6)}${LONG_WORD} ${LONG_WORD}` },
  },
  heading: {
    typical: { text: "Day 2: the coast", level: 2 },
    minimal: { text: "A", level: 3 },
    extreme: { text: `Schlosshotel Kronberg im Taunus ${LONG_WORD}`, level: 1 },
  },
  bullet: {
    typical: { text: marked },
    minimal: { text: "x" },
    extreme: { text: `${prose.repeat(3)}${LONG_WORD}` },
  },
  numbered: {
    typical: { text: "Take the tram to the last stop." },
    minimal: { text: "1" },
    extreme: { text: `${LONG_WORD}${LONG_WORD}` },
  },
  quote: {
    typical: { text: "The best view is the one you walk to." },
    minimal: { text: "Yes." },
    extreme: { text: `${prose.repeat(4)}${LONG_WORD}` },
  },
  divider: { typical: {}, minimal: {}, extreme: {} },
}

/** Named fixtures of an entry: typical, minimal, extreme and any extra ones. */
export function entryFixtures(entry: BlockEntry): Record<string, unknown> {
  if (entry.definition) return entry.definition.fixtures as Record<string, unknown>
  return TEXT_FIXTURES[entry.type as TextBlockType] ?? {}
}
