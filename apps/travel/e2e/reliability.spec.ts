// Reliability, end to end: the nine scenarios of the durable agent run (promises 3 and 9), plus the PDF of
// the demo document (promise 1). The scripted demo (AGENT_MODEL=mock:travel-demo) plays the turns.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test"
import { pageTexts } from "@collarbone/skeleton/testing/pdf"

import { TOOL_ERROR_MESSAGE } from "../mock/travel-demo"
import { editorBlockIds, newWorkspace, openWorkspace, savedBlocks, send, turnOneBlockCount, waitForIdle, type SavedBlock } from "./helpers"

const EXPECTED = turnOneBlockCount()
const BUILD = "Plan five slow days from Lisbon to Porto for two."
const LAST_LINE = "The draft is ready: 5 days, 2 hotels"
const BASE = "http://localhost:3100"

interface ChatBody {
  status: string
  activeRunId: string | null
  messages: { id: string; role: string; parts: { type: string; text?: string; state?: string }[] }[]
}

async function chatOf(request: APIRequestContext, chatId: string): Promise<ChatBody> {
  return (await (await request.get(`/api/chats/${chatId}`)).json()) as ChatBody
}

/** A prompt through the API that returns as soon as the response starts (the body is the run's stream). */
function prompt(chatId: string, text: string, turnId: string = crypto.randomUUID()): Promise<Response> {
  return fetch(`${BASE}/api/chats/${chatId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] }, turnId }),
  })
}

const conversation = (page: Page) => page.getByRole("log", { name: "Conversation" })

/** Every block is saved once, and the editor shows exactly the saved blocks in order. */
async function expectWholeDocument(page: Page, request: APIRequestContext, docId: string): Promise<SavedBlock[]> {
  const saved = await savedBlocks(request, docId)
  expect(saved).toHaveLength(EXPECTED)
  const ids = saved.map((b) => b.id)
  expect(new Set(ids).size).toBe(ids.length)
  await expect.poll(() => editorBlockIds(page, new Set(ids)), { timeout: 30_000 }).toEqual(ids)
  return saved
}

/** One user message and one assistant message, and the assistant's closing line shown once. */
async function expectOneReply(page: Page, request: APIRequestContext, chatId: string): Promise<void> {
  const chat = await chatOf(request, chatId)
  expect(chat.messages.map((m) => m.role)).toEqual(["user", "assistant"])
  await expect(conversation(page).getByText(LAST_LINE)).toHaveCount(1, { timeout: 30_000 })
}

test("1. close the tab mid-run and reopen it later: the run finished on its own, nothing lost or doubled", async ({ context, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Closed tab")
  const first = await context.newPage()
  await openWorkspace(first, docId)
  await send(first, BUILD)
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(4)
  await first.close()

  // No tab is open: the run keeps writing on the server.
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(12)
  const page = await context.newPage()
  await openWorkspace(page, docId)
  await waitForIdle(request, chatId)
  await expectWholeDocument(page, request, docId)
  await expectOneReply(page, request, chatId)
})

test("2. refresh mid-stream: the reply's text is not duplicated", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Refresh")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  await expect(conversation(page).getByText(/^Day 2 is for wandering/)).toBeVisible({ timeout: 60_000 })
  await page.reload()
  await expect(page.locator(".cb-editor .bn-editor")).toBeVisible({ timeout: 60_000 })
  // The text streamed before the reload is shown once while the run goes on.
  await expect(conversation(page).getByText(/^Day 2 is for wandering/)).toHaveCount(1)
  await waitForIdle(request, chatId)
  await expect(conversation(page).getByText(/^Day 2 is for wandering/)).toHaveCount(1)
  await expectWholeDocument(page, request, docId)
  await expectOneReply(page, request, chatId)
})

test("3. two tabs follow one run, and a stop in one stops it in both", async ({ context, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Two tabs")
  const a = await context.newPage()
  await openWorkspace(a, docId)
  await send(a, BUILD)
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(3)

  const b = await context.newPage()
  await openWorkspace(b, docId)
  // Both tabs are attached: each shows the agent working and receives the next blocks.
  for (const page of [a, b]) await expect(page.getByRole("button", { name: "Stop the agent" })).toBeVisible({ timeout: 30_000 })
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(8)
  const midway = (await savedBlocks(request, docId)).map((block) => block.id)
  for (const page of [a, b]) await expect.poll(() => editorBlockIds(page, new Set(midway)), { timeout: 30_000 }).toEqual(midway)

  await b.getByRole("button", { name: "Stop the agent" }).click()
  await waitForIdle(request, chatId)
  for (const page of [a, b]) await expect(page.getByRole("button", { name: "Send" })).toBeVisible({ timeout: 30_000 })
  const saved = (await savedBlocks(request, docId)).map((block) => block.id)
  expect(saved.length).toBeLessThan(EXPECTED)
  for (const page of [a, b]) await expect.poll(() => editorBlockIds(page, new Set(saved)), { timeout: 30_000 }).toEqual(saved)
})

test("4. offline for 10 seconds mid-run: the tab catches up when the connection returns", async ({ page, context, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Offline 10 s")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(3)

  await context.setOffline(true)
  await expect(page.getByText("Offline · agent still working")).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(10_000)
  await context.setOffline(false)

  await waitForIdle(request, chatId)
  await expectWholeDocument(page, request, docId)
  await expectOneReply(page, request, chatId)
})

test("5. a double submit of one turn starts one run; a second prompt while it runs gets 409", async ({ request }) => {
  const { docId, chatId } = await newWorkspace(request, "Double submit")
  const turnId = crypto.randomUUID()
  const [one, two] = await Promise.all([prompt(chatId, BUILD, turnId), prompt(chatId, BUILD, turnId)])
  expect([one.status, two.status]).toEqual([200, 200])
  expect(one.headers.get("x-workflow-run-id")).toBeTruthy()
  expect(two.headers.get("x-workflow-run-id")).toBe(one.headers.get("x-workflow-run-id"))

  const other = await prompt(chatId, "Something else entirely.")
  expect(other.status).toBe(409)
  expect(((await other.json()) as { error: string }).error).toBe("conflict:chat")

  await Promise.all([one.text(), two.text()])
  await waitForIdle(request, chatId)
  const chat = await chatOf(request, chatId)
  expect(chat.messages.map((m) => m.role)).toEqual(["user", "assistant"])
  expect(await savedBlocks(request, docId)).toHaveLength(EXPECTED)
})

test("6. stop saves the partial reply once, and the next prompt is accepted", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Stop")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(7)
  await page.getByRole("button", { name: "Stop the agent" }).click()
  await waitForIdle(request, chatId)

  const stopped = (await savedBlocks(request, docId)).length
  expect(stopped).toBeLessThan(EXPECTED)
  const chat = await chatOf(request, chatId)
  expect(chat.messages.map((m) => m.role)).toEqual(["user", "assistant"])
  const said = chat.messages[1].parts.filter((part) => part.type === "text").map((part) => part.text).join(" ")
  expect(said).toContain("Here is a first draft")
  expect(said).not.toContain(LAST_LINE)
  await expect(conversation(page).getByText(/^Here is a first draft/)).toHaveCount(1)
  // Nothing more lands after the stop.
  await page.waitForTimeout(3_000)
  expect(await savedBlocks(request, docId)).toHaveLength(stopped)

  await send(page, TOOL_ERROR_MESSAGE)
  await expect(conversation(page).getByText(/^That write was refused/)).toBeVisible({ timeout: 30_000 })
  await waitForIdle(request, chatId)
  expect((await chatOf(request, chatId)).messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"])
})

test("7. a tool error is shown in the chat, the turn ends cleanly and the document is untouched", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Tool error")
  await openWorkspace(page, docId)
  await send(page, TOOL_ERROR_MESSAGE)
  await expect(conversation(page).getByText("Could not write to the document")).toBeVisible({ timeout: 30_000 })
  await expect(conversation(page).getByText("Did not complete")).toBeVisible()
  await expect(conversation(page).getByText(/^That write was refused/)).toBeVisible({ timeout: 30_000 })
  await waitForIdle(request, chatId)
  expect(await savedBlocks(request, docId)).toEqual([])
  const tool = (await chatOf(request, chatId)).messages[1].parts.find((part) => part.type.startsWith("tool-"))
  expect(tool?.state).toBe("output-error")
  // The composer is free for the next message.
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible()
})

test("8. a turn id sent again after the turn finished replays the saved reply and starts no run", async ({ request }) => {
  const { chatId } = await newWorkspace(request, "Replay")
  const turnId = crypto.randomUUID()
  const first = await prompt(chatId, TOOL_ERROR_MESSAGE, turnId)
  expect(first.status).toBe(200)
  await first.text()
  await waitForIdle(request, chatId)
  const before = await chatOf(request, chatId)

  const again = await prompt(chatId, TOOL_ERROR_MESSAGE, turnId)
  expect(again.status).toBe(200)
  expect(again.headers.get("x-chat-turn")).toBe("replay")
  expect(again.headers.get("x-workflow-run-id")).toBe(first.headers.get("x-workflow-run-id"))
  // The saved reply comes back whole, as one text part per paragraph.
  expect(await again.text()).toContain("That write was refused, so nothing changed in the document.")
  const after = await chatOf(request, chatId)
  expect(after.messages.map((m) => m.id)).toEqual(before.messages.map((m) => m.id))
  expect(after.status).toBe("idle")
})

test("9. after another tab started a new turn, a reconnecting tab resets and shows that turn", async ({ context, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Reset binding")
  const page = await context.newPage()
  await openWorkspace(page, docId)
  await send(page, TOOL_ERROR_MESSAGE)
  await waitForIdle(request, chatId)

  await expect(conversation(page).getByText(/^That write was refused/)).toHaveCount(1, { timeout: 30_000 })

  // This tab goes offline; meanwhile another client sends the next message and its turn runs.
  await context.setOffline(true)
  // A message picked by its text (byMessage in the demo script) plays the same turn at any position.
  const started = await prompt(chatId, TOOL_ERROR_MESSAGE)
  expect(started.status).toBe(200)
  await page.waitForTimeout(2_000)
  await context.setOffline(false)

  // Back online, the tab drops its old cursor and shows the other client's turn once.
  await expect(conversation(page).getByText(TOOL_ERROR_MESSAGE)).toHaveCount(2, { timeout: 30_000 })
  await started.text()
  await waitForIdle(request, chatId)
  await expect(conversation(page).getByText(/^That write was refused/)).toHaveCount(2, { timeout: 30_000 })
  expect((await chatOf(request, chatId)).messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"])
  expect(await savedBlocks(request, docId)).toEqual([])
})

test("the PDF of the demo document is a valid PDF with its texts, and no card is split across pages", async ({ request }) => {
  const { docId, chatId } = await newWorkspace(request, "PDF")
  const run = await prompt(chatId, BUILD)
  expect(run.status).toBe(200)
  await run.text()
  await waitForIdle(request, chatId)
  const blocks = await savedBlocks(request, docId)
  expect(blocks).toHaveLength(EXPECTED)

  const response = await request.get(`/api/docs/${docId}/pdf`, { timeout: 90_000 })
  expect(response.status()).toBe(200)
  expect(response.headers()["content-type"]).toBe("application/pdf")
  const pdf = new Uint8Array(await response.body())
  expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-")

  // Labels are set in capitals by CSS, so the PDF text is compared without case.
  const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase()
  const pages = pageTexts(pdf).map(flat)
  expect(pages.length).toBeGreaterThan(2)
  const whole = pages.join(" ")
  for (const text of ["Lisbon to Porto, slowly", "Into the hills of Sintra", "Pena Palace with a private guide", "Your trip at a glance", "€2,446"]) {
    expect(whole).toContain(flat(text))
  }

  // A card (a block that must stay together) shows all of its free text on one page.
  const cards = ["dayHeader", "activity", "stay", "transport", "note", "statStrip", "gallery"]
  const TEXT_FIELDS = ["title", "name", "summary", "description", "text"]
  let checked = 0
  for (const block of blocks.filter((b) => cards.includes(b.type))) {
    const texts = TEXT_FIELDS.map((key) => block.data[key]).filter((value): value is string => typeof value === "string").map(flat)
    if (texts.length < 2) continue
    const pagesOf = texts.map((text) => pages.flatMap((page, index) => (page.includes(text) ? [index] : [])))
    for (const [i, found] of pagesOf.entries()) expect(found, `"${texts[i]}" of ${block.type} is in the PDF`).not.toEqual([])
    const shared = pagesOf.reduce((common, found) => common.filter((index) => found.includes(index)))
    expect(shared, `${block.type} "${texts[0]}" is on one page`).not.toEqual([])
    checked += 1
  }
  expect(checked).toBeGreaterThan(8)
})
