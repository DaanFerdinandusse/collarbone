import { describe, expect, test } from "vitest"

import { describeChatError, runIdFromReconnectApi, sessionFetch } from "./chat-transport"

describe("chat transport", () => {
  test("the run id comes from the transport's default reconnect URL only", () => {
    expect(runIdFromReconnectApi("/api/chats/c1/messages/wrun_1/stream", "c1")).toBe("wrun_1")
    expect(runIdFromReconnectApi("/api/chats/c1/messages/c1/stream", "c1")).toBeUndefined()
    expect(runIdFromReconnectApi("/api/chats/c1/messages/none/stream", "c1")).toBeUndefined()
    expect(runIdFromReconnectApi("/api/chats/c1/stream", "c1")).toBeUndefined()
  })

  test("204 and 205 become a bare finish; a POST binds its run", async () => {
    const bound: (string | undefined)[] = []
    const reply = (status: number, headers: Record<string, string> = {}) => async () =>
      new Response(status === 204 || status === 205 ? null : "data: {}\n\n", { status, headers })
    const idle = await sessionFetch((run) => bound.push(run), reply(204))("/x")
    expect(idle.status).toBe(200)
    expect(await idle.text()).toBe('data: {"type":"finish"}\n\n')
    await sessionFetch((run) => bound.push(run), reply(205))("/x")
    await sessionFetch((run) => bound.push(run), reply(200, { "x-workflow-run-id": "wrun_9" }))("/x", { method: "POST" })
    expect(bound).toEqual([undefined, "wrun_9"])
  })

  test("route errors read as their message; dropped connections say so", () => {
    expect(describeChatError(new Error('Failed to fetch chat: 409 {"error":"conflict:chat","message":"A reply is still running."}'))).toBe(
      "A reply is still running.",
    )
    expect(describeChatError(new Error("Failed to reconnect after 5 consecutive errors."))).toContain("connection dropped")
    expect(describeChatError(null)).toBeNull()
  })
})
