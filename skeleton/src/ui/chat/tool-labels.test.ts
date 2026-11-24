import { STOPPED_TOOL_ERROR } from "../../client/types"
import { describe, expect, it } from "vitest"
import { blockLabel, describeTool, joinLabels, rejectionsOf, type LabelContext } from "./tool-labels"
import type { ToolCall } from "./transcript"

const TITLES: Record<string, string> = {
  paragraph: "Paragraph",
  heading: "Heading",
  dayHeader: "Day",
  stay: "Stay",
  transport: "Transport",
}

const ctx: LabelContext = {
  titleOf: (type) => TITLES[type] ?? type,
  blockOf: (id) =>
    id === "b1" ? { type: "stay", data: { name: "Hanging Gardens Villa", nights: 3 } } : undefined,
}

function call(toolName: string, state: ToolCall["state"], input: unknown, output?: unknown): ToolCall {
  return { toolName, toolCallId: "c1", state, input, output, errorText: state === "output-error" ? "boom" : null }
}

const threeBlocks = {
  after: null,
  blocks: [
    { type: "dayHeader", label: "Day 2", title: "Rice terraces and a cooking class in the hills" },
    { type: "stay", name: "Hanging Gardens Villa", nights: 3 },
    { type: "transport", mode: "car" },
  ],
}

describe("blockLabel", () => {
  it("uses a heading's words", () => {
    expect(blockLabel("heading", { text: [{ type: "text", text: "Getting there", styles: {} }] }, ctx)).toBe(
      "Getting there",
    )
  })

  it("uses a streaming heading's partial string", () => {
    expect(blockLabel("heading", { text: "Getting th" }, ctx)).toBe("Getting th")
  })

  it("uses a short label or title field, else the block title", () => {
    expect(blockLabel("dayHeader", { label: "Day 2" }, ctx)).toBe("Day 2")
    expect(blockLabel("stay", { name: "Villa" }, ctx)).toBe("Stay")
    expect(blockLabel("stay", { title: "x".repeat(80) }, ctx)).toBe("Stay")
  })

  it("shortens a long heading", () => {
    const label = blockLabel("heading", { text: "A".repeat(60) }, ctx)
    expect(label.length).toBe(32)
    expect(label.endsWith("…")).toBe(true)
  })

  it("names a block without a type plainly", () => {
    expect(blockLabel(undefined, {}, ctx)).toBe("Block")
  })
})

describe("joinLabels", () => {
  it("lists up to three labels and counts the rest", () => {
    expect(joinLabels(["Day 2", "Stay", "Transport"])).toBe("Day 2, Stay, Transport")
    expect(joinLabels(["A", "B", "C", "D", "E"])).toBe("A, B and 3 more")
  })
})

describe("rejectionsOf", () => {
  it("reads the runtime's tool output, where a write names the item as `block`", () => {
    expect(
      rejectionsOf({ summary: "", accepted: [], rejected: [{ block: 2, reason: "invalid-data", message: "x" }] }),
    ).toEqual([{ index: 2, reason: "invalid-data" }])
  })

  it("reads the store's rejected list at the top level or under result", () => {
    expect(rejectionsOf({ rejected: [{ index: 1, reason: "invalid-data" }] })).toEqual([
      { index: 1, reason: "invalid-data" },
    ])
    expect(rejectionsOf({ result: { rejected: [{ reason: "conflict" }] } })).toEqual([
      { index: null, reason: "conflict" },
    ])
  })

  it("ignores anything else", () => {
    expect(rejectionsOf("conflict")).toEqual([])
    expect(rejectionsOf({ rejected: [{ index: 0 }] })).toEqual([])
    expect(rejectionsOf(null)).toEqual([])
  })
})

describe("describeTool: write_blocks", () => {
  it("counts the blocks while the input streams and marks only the last as active", () => {
    const d = describeTool(call("write_blocks", "input-streaming", threeBlocks), ctx)
    expect(d.title).toBe("Writing 3 blocks")
    expect(d.status).toBe("active")
    expect(d.lines.map((l) => [l.label, l.status])).toEqual([
      ["Day 2", "done"],
      ["Stay", "done"],
      ["Transport", "active"],
    ])
  })

  it("skips a streamed item that has no type yet", () => {
    const d = describeTool(call("write_blocks", "input-streaming", { after: null, blocks: [{ type: "stay" }, {}] }), ctx)
    expect(d.title).toBe("Writing 1 block")
  })

  it("says only 'Writing' before the first item arrives", () => {
    expect(describeTool(call("write_blocks", "input-streaming", undefined), ctx).title).toBe("Writing")
  })

  it("settles into the list of what was written", () => {
    const d = describeTool(call("write_blocks", "output-available", threeBlocks, { rejected: [] }), ctx)
    expect(d.title).toBe("Wrote Day 2, Stay, Transport")
    expect(d.status).toBe("done")
    expect(d.lines.every((l) => l.status === "done")).toBe(true)
  })

  it("names what was left out when some items were rejected", () => {
    const d = describeTool(
      call("write_blocks", "output-available", threeBlocks, { rejected: [{ block: 1, reason: "invalid-data" }] }),
      ctx,
    )
    expect(d.title).toBe("Wrote Day 2, Transport")
    expect(d.notes).toEqual(["Left out Stay"])
    expect(d.lines[1].status).toBe("error")
  })

  it("reports a failed call plainly, without the error text", () => {
    const d = describeTool(call("write_blocks", "output-error", threeBlocks), ctx)
    expect(d.title).toBe("Could not write 3 blocks")
    expect(d.status).toBe("error")
  })
})

describe("describeTool: single-block tools", () => {
  it("names the block from the document while the update runs and after it lands", () => {
    expect(describeTool(call("update_block", "input-available", { id: "b1" }), ctx).title).toBe("Updating Stay")
    expect(describeTool(call("update_block", "output-available", { id: "b1" }, { rejected: [] }), ctx).title).toBe(
      "Updated Stay",
    )
  })

  it("names the block from the new data when it has a label", () => {
    const input = { id: "b9", data: { type: "dayHeader", label: "Day 3" } }
    expect(describeTool(call("update_block", "input-streaming", input), ctx).title).toBe("Updating Day 3")
  })

  it("shows a conflict plainly: the person's version was kept", () => {
    const d = describeTool(
      call("update_block", "output-available", { id: "b1" }, { rejected: [{ id: "b1", reason: "conflict" }] }),
      ctx,
    )
    expect(d.title).toBe("Kept your version of Stay")
    expect(d.status).toBe("done")
    const removed = describeTool(
      call("remove_block", "output-available", { id: "b1" }, { rejected: [{ index: 0, reason: "conflict" }] }),
      ctx,
    )
    expect(removed.title).toBe("Kept your version of Stay")
  })

  it("covers remove, move and read", () => {
    expect(describeTool(call("remove_block", "output-available", { id: "b1" }, {}), ctx).title).toBe("Removed Stay")
    const stopped = { ...call("write_blocks", "output-error", { after: null, blocks: [{ type: "stay", name: "X", nights: 1 }] }), errorText: STOPPED_TOOL_ERROR }
    expect(describeTool(stopped, ctx)).toMatchObject({ title: "Stopped before this step finished", status: "waiting" })
    // A block gone before this tab saw it is named by the type the tool reported.
    const gone = call("remove_block", "output-available", { id: "zz" }, { accepted: [{ id: "zz", type: "stay", action: "removed" }] })
    expect(describeTool(gone, ctx).title).toBe("Removed Stay")
    expect(describeTool(call("remove_block", "output-available", { id: "zz" }, {}), ctx).title).toBe("Removed Block")
    expect(describeTool(call("move_block", "input-available", { id: "b1", after: null }), ctx).title).toBe(
      "Moving Stay",
    )
    expect(describeTool(call("read_document", "input-available", {}), ctx).title).toBe("Reading the document")
    expect(describeTool(call("read_document", "output-available", {}, {}), ctx).title).toBe("Read the document")
  })

  it("gives an unknown tool a plain humanized title, never its payload", () => {
    const d = describeTool(call("search_hotelRates", "output-available", { q: "x" }, { a: 1 }), ctx)
    expect(d.title).toBe("Search hotel rates")
  })
})
