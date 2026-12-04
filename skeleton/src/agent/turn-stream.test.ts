import { afterEach, describe, expect, test, vi } from "vitest"
import { getRun } from "workflow/api"

import type { ChatStreamPart } from "./stream"
import { readTurnMessage, turnUIStream } from "./turn-stream"

vi.mock("workflow/api", () => ({ getRun: vi.fn() }))

function openRun(parts: ChatStreamPart[], status = () => Promise.resolve("completed")) {
  const cancel = vi.fn()
  const stream = new ReadableStream<ChatStreamPart>({
    start(controller) {
      for (const part of parts) controller.enqueue(part)
    },
    cancel,
  })
  const readStatus = vi.fn(status)
  vi.mocked(getRun).mockReturnValue({
    get status() { return readStatus() },
    getReadable: () => stream,
  } as unknown as ReturnType<typeof getRun>)
  return { cancel, readStatus }
}

afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe("turn stream lifecycle", () => {
  test("plays queued parts, then closes and cancels an open feed after the terminal grace period", async () => {
    vi.useFakeTimers()
    const { cancel } = openRun([{ type: "turn-error", errorText: "interrupted" }])
    const reader = turnUIStream({ runId: "run", turnId: "turn" }).getReader()
    const chunks = (async () => {
      const received = []
      for (let result = await reader.read(); !result.done; result = await reader.read()) {
        received.push(result.value.type)
      }
      return received
    })()

    await vi.advanceTimersByTimeAsync(4_499)
    expect(cancel).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await chunks).toEqual(["start", "start-step", "error", "finish-step", "finish"])
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  test("disconnect cancels the source and clears the pending status check", async () => {
    vi.useFakeTimers()
    const { cancel, readStatus } = openRun([])
    const reader = turnUIStream({ runId: "run", turnId: "turn" }).getReader()
    await reader.read()
    await reader.cancel()

    await vi.advanceTimersByTimeAsync(6_000)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(readStatus).not.toHaveBeenCalled()
  })

  test("recovers partial text from an idle feed and cancels its pending read", async () => {
    vi.useFakeTimers()
    const { cancel } = openRun([
      { type: "text-start", id: "text" },
      { type: "text-delta", id: "text", text: "Draft" },
    ])
    const reply = readTurnMessage({ runId: "run", turnId: "turn", idleMs: 200 })
    await vi.advanceTimersByTimeAsync(200)
    expect(await reply).toMatchObject({ id: "a-turn", parts: expect.arrayContaining([
      expect.objectContaining({ type: "text", text: "Draft" }),
    ]) })
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  test("reads only through the requested persistence marker", async () => {
    const { cancel } = openRun([
      { type: "turn-marker", id: "different" },
      { type: "text-start", id: "text" },
      { type: "text-delta", id: "text", text: "First" },
      { type: "text-end", id: "text" },
      { type: "turn-marker", id: "checkpoint" },
      { type: "text-start", id: "late" },
      { type: "text-delta", id: "late", text: "Later" },
    ])
    const reply = await readTurnMessage({ runId: "run", turnId: "turn", untilMarker: "checkpoint" })
    expect(reply?.parts.filter((part) => part.type === "text").map((part) => part.text)).toEqual(["First"])
    expect(cancel).toHaveBeenCalledTimes(1)
  })
})
