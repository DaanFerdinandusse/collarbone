import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, test, vi } from "vitest"
import { z } from "zod"

import { defineBlock } from "../blocks/define-block"
import { createRegistry } from "../blocks/registry"
import { InlineText } from "../blocks/text-render"
import type { Block } from "../doc"
import { ghostId } from "../doc/ids"
import { DocumentView } from "./document-view"

const card = defineBlock({
  type: "card",
  title: "Card",
  agent: { whenToUse: "A card." },
  schema: z.object({ title: z.string().min(1) }),
  fixtures: { typical: { title: "Lisbon" }, minimal: { title: "A" }, extreme: { title: "B" } },
  pdf: { keepTogether: true, splitAt: "li" },
  Render: ({ data, mode }) => <p className="card">{`${data.title} (${mode})`}</p>,
})

const fragile = defineBlock({
  type: "fragile",
  title: "Fragile",
  agent: { whenToUse: "Throws." },
  schema: z.object({ title: z.string() }),
  fixtures: { typical: { title: "x" }, minimal: { title: "x" }, extreme: { title: "x" } },
  Render: () => {
    throw new Error("broken render")
  },
})

const registry = createRegistry([card, fragile])

let n = 0
const block = (type: string, data: unknown, id = `b${n++}`): Block => ({ id, type, data, v: 1, by: "agent" })
const view = (blocks: Block[], mode: "read" | "print" = "read") =>
  renderToStaticMarkup(<DocumentView doc={{ blocks }} registry={registry} mode={mode} />)

afterEach(() => {
  vi.restoreAllMocks()
})

describe("DocumentView", () => {
  test("renders inside the container named doc, with the mode", () => {
    expect(view([block("paragraph", { text: "Hi" })], "print")).toMatch(/^<article class="cb-doc" data-mode="print">/)
  })

  test("numbers consecutive items as one list and restarts after any other block", () => {
    const html = view([
      block("numbered", { text: "one" }),
      block("numbered", { text: "" }),
      block("numbered", { text: "two" }),
      block("paragraph", { text: "between" }),
      block("numbered", { text: "again" }),
      block("bullet", { text: "dot" }),
    ])
    const lists: string[] = html.match(/<(ol|ul) class="cb-list[^"]*">.*?<\/\1>/g) ?? []
    expect(lists).toHaveLength(3)
    expect(lists[0]).toMatch(/^<ol/)
    expect(lists[0].match(/<li /g)).toHaveLength(2)
    expect(lists[1]).toMatch(/^<ol.*again/)
    expect(lists[2]).toMatch(/^<ul.*dot/)
  })

  test("empty text blocks and ghost ids render nothing", () => {
    const html = view([
      block("paragraph", { text: "" }),
      block("heading", { text: "   ", level: 2 }),
      block("paragraph", { text: "ghost" }, ghostId("call", 0)),
      block("quote", { text: "kept" }),
    ])
    expect(html).not.toContain("ghost")
    expect(html.match(/data-block-id/g)).toHaveLength(1)
  })

  test("one bad block never takes the others with it", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const html = view([
      block("card", { title: "" }),
      block("mystery", { title: "x" }),
      block("fragile", { title: "x" }),
      block("card", { title: "Porto" }),
    ])
    expect(html.match(/data-block-id/g)).toHaveLength(1)
    expect(html).toContain("Porto (read)")
    expect(console.error).toHaveBeenCalledTimes(3)
  })

  test("pagination classes come from the block definitions", () => {
    const html = view([block("heading", { text: "Day 1", level: 2 }), block("paragraph", { text: "Walk." }), block("card", { title: "Lisbon" })])
    expect(html).toContain(`class="cb-block cb-text cb-keep-with-next" data-block-id`)
    expect(html).toContain(`class="cb-block cb-custom cb-keep-together" data-block-id`)
    expect(html).toContain(`<style>.cb-doc [data-block-type="card"] :is(li){break-inside:avoid}</style>`)
  })

  test("a heading followed by a keep-together block forms one keep group", () => {
    const html = view([block("heading", { text: "Day 1", level: 1 }), block("heading", { text: "Morning", level: 3 }), block("card", { title: "Lisbon" })])
    expect(html).toMatch(/<div class="cb-keep-group">(<div class="cb-block cb-text" [^>]*><h\d.*?<\/div>){2}<div class="cb-block cb-custom cb-keep-together"/)
    expect(html).not.toContain("cb-keep-with-next")
  })

  test("two headings in a row form a keep group that keeps with the next block", () => {
    const html = view([block("heading", { text: "Day 1", level: 1 }), block("heading", { text: "Morning", level: 3 }), block("paragraph", { text: "Walk." })])
    expect(html).toMatch(/<div class="cb-keep-group cb-keep-with-next">(<div class="cb-block cb-text" [^>]*><h\d.*?<\/div>){2}<\/div><div class="cb-block cb-text"/)
    const atEnd = view([block("paragraph", { text: "Walk." }), block("heading", { text: "A", level: 2 }), block("heading", { text: "B", level: 2 })])
    expect(atEnd).toContain(`<div class="cb-keep-group">`)
  })

  test("renders marks and only safe links", () => {
    const html = renderToStaticMarkup(
      <InlineText
        content={[
          { type: "text", text: "bold", styles: { bold: true, italic: true } },
          { type: "link", href: "https://example.com", content: [{ type: "text", text: "site", styles: {} }] },
          { type: "link", href: "javascript:alert(1)", content: [{ type: "text", text: "evil", styles: {} }] },
          { type: "link", href: "#day-2", content: [{ type: "text", text: "day 2", styles: {} }] },
        ]}
      />,
    )
    expect(html).toContain("<strong><em>bold</em></strong>")
    expect(html).toContain(`<a class="cb-link" href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">site</a>`)
    expect(html).toContain("<span>evil</span>")
    expect(html).toContain(`<a class="cb-link" href="#day-2">day 2</a>`)
  })

  test("a block can read the document: a total over the cards before it", () => {
    const count = defineBlock({
      type: "count",
      title: "Count",
      agent: { whenToUse: "Counts the cards." },
      schema: z.object({ label: z.string() }),
      fixtures: { typical: { label: "Cards" }, minimal: { label: "c" }, extreme: { label: "c" } },
      Render: ({ data, doc }) => <p className="count">{`${data.label}: ${doc.blocks.filter((b) => b.type === "card").length}`}</p>,
    })
    const both = createRegistry([card, count])
    const blocks = [block("card", { title: "One" }), block("card", { title: "Two" }), block("count", { label: "Cards" })]
    expect(renderToStaticMarkup(<DocumentView doc={{ blocks }} registry={both} mode="read" />)).toContain("Cards: 2")
    // A test may render one block of a larger document.
    const alone = renderToStaticMarkup(<DocumentView doc={{ blocks: [blocks[2]] }} registry={both} mode="print" context={{ blocks }} />)
    expect(alone).toContain("Cards: 2")
    expect(alone).not.toContain("One")
  })
})
