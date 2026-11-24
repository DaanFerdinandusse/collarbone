import { fc, test } from "@fast-check/vitest"
import type { UIMessage } from "ai"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect } from "vitest"

import { createChatStore, type ChatStore } from "../db/chat-store"
import { createPgliteDb, type DB, type PgliteDb } from "../db/client"
import { docOps } from "../db/schema"
import { createDocStore } from "../db/store"
import { turnGuard, TurnSupersededError } from "../db/turn-guard"
import { testRegistry } from "../doc/test-support/registry"
import { finalizeTurnMessage } from "./messages"
import { assistantMessageIdFor } from "./stream"

let db: PgliteDb
let chats: ChatStore

beforeAll(async () => {
  db = await createPgliteDb()
  chats = createChatStore({ db })
})

afterAll(async () => {
  await db.$client.close()
})

let counter = 0
const fresh = (prefix: string) => `${prefix}-${++counter}`

const userMessage = (turnId: string): UIMessage => ({
  id: fresh("u"),
  role: "user",
  parts: [{ type: "text", text: "Plan the trip." }],
  metadata: { turnId },
})

async function newChat(): Promise<{ docId: string; chatId: string }> {
  const doc = await createDocStore({ db, registry: testRegistry }).createDoc({ title: "Probe" })
  const chat = await chats.createChat({ docId: doc.id })
  return { docId: doc.id, chatId: chat.id }
}

// ---------------------------------------------------------------------------------------------
// Property 3: whatever happens to a turn (it finishes, fails, is stopped, its persist step is
// retried, its reply is saved late from a pending record, a newer turn starts), the transcript
// holds at most one message a-<turnId>, and exactly one once any save of it succeeded.

type TurnEvent =
  | { kind: "persist"; text: string } // persistTurnStep (a retry repeats it)
  | { kind: "pending" } // the save failed: markPendingSave, saved later by the heal path
  | { kind: "stop" }
  | { kind: "release"; status: "idle" | "failed" }
  | { kind: "nextTurn" } // the lock moved to a newer turn

const turnEvent: fc.Arbitrary<TurnEvent> = fc.oneof(
  fc.record({ kind: fc.constant("persist" as const), text: fc.string({ minLength: 0, maxLength: 8 }) }),
  fc.constant({ kind: "pending" as const }),
  fc.constant({ kind: "stop" as const }),
  fc.record({ kind: fc.constant("release" as const), status: fc.constantFrom("idle" as const, "failed" as const) }),
  fc.constant({ kind: "nextTurn" as const }),
)

function streamedReply(turnId: string, text: string, stopped: boolean): UIMessage {
  const streamed: UIMessage = {
    id: assistantMessageIdFor(turnId),
    role: "assistant",
    parts: [{ type: "step-start" }, { type: "text", text, state: "streaming" }],
  }
  return finalizeTurnMessage(streamed, { turnId, kind: "turn", ...(stopped ? { stopped: true } : {}) })
}

// ---------------------------------------------------------------------------------------------
// Property 4: tool writes of two turns interleave with lock moves and stop requests. Every write
// that committed did so while its turn held the lock with no stop requested; every refused write
// left no log row behind.

type Race =
  | { kind: "write"; turn: 0 | 1; text: string }
  | { kind: "move" } // the lock passes to the other turn
  | { kind: "stop" }

const race: fc.Arbitrary<Race> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("write" as const), turn: fc.constantFrom(0 as const, 1 as const), text: fc.string({ minLength: 1, maxLength: 6 }) }) },
  { weight: 1, arbitrary: fc.constant({ kind: "move" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "stop" as const }) },
)

/** A db whose transactions report their commit and result, in commit order (PGlite runs one at a time). */
function recording(base: DB, commits: string[][], label: string[]): DB {
  const db = Object.create(base) as DB
  db.transaction = ((fn: Parameters<DB["transaction"]>[0]) =>
    base.transaction(fn).then((result) => {
      commits.push([...label, JSON.stringify(result ?? null)])
      return result
    })) as DB["transaction"]
  return db
}

describe("durable-agent-stream", () => {
  // Feature: durable-agent-stream, Property 3: The assistant message is saved exactly once
  test.prop([fc.array(turnEvent, { minLength: 1, maxLength: 12 })], { numRuns: 100 })(
    "the assistant message is saved exactly once",
    async (events) => {
      const { chatId } = await newChat()
      const turnId = fresh("turn")
      const runId = fresh("run")
      expect((await chats.takeTurnLock(chatId, turnId, userMessage(turnId))).kind).toBe("locked")
      let saved = false
      let stopped = false
      for (const event of events) {
        switch (event.kind) {
          case "persist":
            saved = (await chats.saveTurnMessage(chatId, turnId, streamedReply(turnId, event.text, stopped))) || saved
            break
          case "pending":
            if (await chats.markPendingSave(chatId, turnId, runId)) {
              saved = (await chats.savePendingMessage(chatId, runId, streamedReply(turnId, "late", stopped))) || saved
            }
            break
          case "stop":
            stopped = (await chats.requestStop(chatId)) !== null || stopped
            break
          case "release":
            await chats.releaseTurn(chatId, turnId, { status: event.status })
            break
          case "nextTurn": {
            await chats.releaseTurn(chatId, turnId, { status: "idle" })
            const next = fresh("turn")
            await chats.takeTurnLock(chatId, next, userMessage(next))
            break
          }
        }
        const chat = await chats.getChat(chatId)
        const copies = chat?.messages.filter((m) => m.id === assistantMessageIdFor(turnId)) ?? []
        expect(copies.length).toBeLessThanOrEqual(1)
      }
      const chat = await chats.getChat(chatId)
      const copies = chat?.messages.filter((m) => m.id === assistantMessageIdFor(turnId)) ?? []
      expect(copies.length).toBe(saved ? 1 : 0)
      if (saved) {
        // The reply follows its own user message.
        const at = chat!.messages.findIndex((m) => m.id === assistantMessageIdFor(turnId))
        expect((chat!.messages[at - 1]?.metadata as { turnId?: string } | undefined)?.turnId).toBe(turnId)
      }
    },
  )

  // Feature: durable-agent-stream, Property 4: A write from a turn that is no longer active never lands
  test.prop([fc.scheduler(), fc.array(race, { minLength: 1, maxLength: 10 })], { numRuns: 100 })(
    "a write from a turn that is no longer active never lands",
    async (s, steps) => {
      const { docId, chatId } = await newChat()
      const turns = [fresh("turn"), fresh("turn")] as const
      await chats.takeTurnLock(chatId, turns[0], userMessage(turns[0]))
      const commits: string[][] = []
      const outcomes = new Map<string, "landed" | "refused">()
      let holder = 0

      const tasks = steps.map((step, i) =>
        s.schedule(Promise.resolve(i)).then(async () => {
          if (step.kind === "write") {
            const opId = `${turns[step.turn]}:call${i}`
            const store = createDocStore({ db: recording(db, commits, ["write", String(step.turn)]), registry: testRegistry })
            try {
              await store.submitOps(
                docId,
                { opId, actor: "agent", ops: [{ kind: "insert", block: { id: `b${counter}x${i}`, type: "paragraph", data: { text: step.text } }, after: null }] },
                { turnId: turns[step.turn], guard: turnGuard({ chatId, turnId: turns[step.turn] }) },
              )
              outcomes.set(opId, "landed")
            } catch (error) {
              expect(error).toBeInstanceOf(TurnSupersededError)
              outcomes.set(opId, "refused")
            }
          } else if (step.kind === "move") {
            const from = holder
            if (await createChatStore({ db: recording(db, commits, ["release"]) }).releaseTurn(chatId, turns[from], { status: "idle" })) {
              holder = 1 - from
              await createChatStore({ db: recording(db, commits, ["lock", String(holder)]) }).takeTurnLock(chatId, turns[holder], userMessage(turns[holder]))
            }
          } else {
            await createChatStore({ db: recording(db, commits, ["stop"]) }).requestStop(chatId)
          }
        }),
      )
      await s.waitFor(Promise.all(tasks))

      // Replay the commits in order: every landed write committed while its turn held the lock
      // and no stop was requested. (A refused write rolled back, so it never shows up here.)
      let active: number | null = 0
      let stopped = false
      for (const [kind, ...rest] of commits) {
        const result = JSON.parse(rest.at(-1) ?? "null") as unknown
        if (kind === "release" && result === true) [active, stopped] = [null, false]
        else if (kind === "lock" && (result as { kind?: string }).kind === "locked") [active, stopped] = [Number(rest[0]), false]
        else if (kind === "stop" && result !== null) stopped = true
        else if (kind === "write") {
          expect(active).toBe(Number(rest[0]))
          expect(stopped).toBe(false)
        }
      }
      const rows = await db.select().from(docOps).where(eq(docOps.docId, docId))
      const landed = [...outcomes].filter(([, outcome]) => outcome === "landed").map(([opId]) => opId)
      expect(rows.map((row) => row.opId).sort()).toEqual(landed.sort())
      for (const row of rows) expect(row.opId.startsWith(`${row.turnId}:`)).toBe(true)
    },
  )
})
