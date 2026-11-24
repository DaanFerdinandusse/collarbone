// Editing together, end to end: the scripted demo (AGENT_MODEL=mock:travel-demo) writes into a real
// workspace while the test acts as the person. Contract sections 6 and 7, promises 2, 3, 4 and 8.
import { expect, test } from "@playwright/test"

import {
  block,
  caretAtEnd,
  editorBlockIds,
  field,
  focusFieldEnd,
  INTRO,
  newWorkspace,
  openWorkspace,
  paragraph,
  savedBlocks,
  send,
  textOf,
  turnOneBlockCount,
  waitForIdle,
} from "./helpers"

const EXPECTED = turnOneBlockCount()
const BUILD = "Plan five slow days from Lisbon to Porto for two."
const SLOWER = "Make day 3 slower."

test("the demo turn streams: ghosts appear, become real blocks, and only real blocks are saved", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Streams")
  await openWorkspace(page, docId)
  await send(page, BUILD)

  await expect(page.locator(".cb-editor .cb-editor-ghost").first()).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.cb-editor .bn-block-outer .cb-custom[data-block-type="cover"]')).toBeVisible({ timeout: 30_000 })
  // Ghosts are widgets, never blocks of the editor's document.
  expect(await page.locator('.cb-editor .bn-block-outer[data-id^="ghost-"]').count()).toBe(0)

  await waitForIdle(request, chatId)
  await expect(page.locator(".cb-editor .cb-editor-ghost")).toHaveCount(0)
  const saved = await savedBlocks(request, docId)
  expect(saved).toHaveLength(EXPECTED)
  expect(saved.filter((b) => b.id.startsWith("ghost-"))).toEqual([])
  expect(new Set(saved.map((b) => b.id)).size).toBe(saved.length)
  // Loading the agent's blocks into the editor never turned into an edit of the person's.
  expect(saved.every((b) => b.by === "agent")).toBe(true)
  const ids = saved.map((b) => b.id)
  expect(await editorBlockIds(page, new Set(ids))).toEqual(ids)
})

test("a reload in the middle of the stream ends in the same document, with no duplicates", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Reload")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  await expect.poll(async () => (await savedBlocks(request, docId)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(6)

  await page.reload()
  await expect(page.locator(".cb-editor .bn-editor")).toBeVisible({ timeout: 60_000 })
  await waitForIdle(request, chatId)

  const saved = await savedBlocks(request, docId)
  expect(saved).toHaveLength(EXPECTED)
  const ids = saved.map((b) => b.id)
  expect(new Set(ids).size).toBe(ids.length)
  await expect.poll(() => editorBlockIds(page, new Set(ids))).toEqual(ids)
  const shown = await page.locator(".cb-editor .bn-block-outer").evaluateAll((els) => els.map((el) => el.getAttribute("data-id")))
  expect(new Set(shown).size).toBe(shown.length)
  await expect(page.locator(".cb-editor .cb-editor-ghost")).toHaveCount(0)
})

test("the person types into a paragraph and a card field while the agent writes: both edits persist", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Together")
  await openWorkspace(page, docId)
  await send(page, BUILD)

  const intro = paragraph(page, INTRO)
  await expect(intro).toBeVisible({ timeout: 30_000 })
  await expect(page.locator(".cb-editor[data-working]")).toHaveCount(1)
  await caretAtEnd(intro)
  await page.keyboard.type(" Edited while writing.", { delay: 20 })

  const title = field(page, "Lisbon to Porto, slowly")
  await caretAtEnd(title)
  await page.keyboard.type(" (draft)", { delay: 20 })
  await page.keyboard.press("Escape")
  // The agent was still writing other blocks during both edits.
  expect((await savedBlocks(request, docId)).length).toBeLessThan(EXPECTED)

  await waitForIdle(request, chatId)
  await expect
    .poll(async () => {
      const saved = await savedBlocks(request, docId)
      const cover = saved.find((b) => b.type === "cover")
      const first = saved.find((b) => b.type === "paragraph")
      return [saved.length, cover?.data.title, first ? textOf(first.data).endsWith(" Edited while writing.") : false]
    })
    .toEqual([EXPECTED, "Lisbon to Porto, slowly (draft)", true])

  await page.reload()
  await expect(paragraph(page, INTRO)).toHaveText(/ Edited while writing\.$/, { timeout: 60_000 })
  await expect(field(page, "Lisbon to Porto, slowly (draft)")).toBeVisible()
})

test("the agent's update of a block the person just edited is kept back: the person's version stays", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Conflict")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  await waitForIdle(request, chatId)

  await send(page, SLOWER)
  // The agent has read the document; it updates day 3's header and then Pena: edit Pena in between.
  await expect(page.getByText(/^Read the document\b/).first()).toBeVisible({ timeout: 30_000 })
  const description = field(page, "Ana meets you at the gate before the coaches")
  await focusFieldEnd(description)
  await page.keyboard.insertText(" Ask for Ana.")
  await page.keyboard.press("Escape")

  await waitForIdle(request, chatId)
  await expect(page.getByText(/Kept your version of/).first()).toBeVisible()
  const pena = (await savedBlocks(request, docId)).find((b) => b.data.title === "Pena Palace with a private guide")
  expect(pena?.data.description).toMatch(/ Ask for Ana\.$/)
  expect(pena?.data.time).toBe("09:30")
  expect(pena?.by).toBe("human")
})

test("the block the agent is updating rejects typing while it is locked", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Lock")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  await waitForIdle(request, chatId)
  const before = (await savedBlocks(request, docId)).find((b) => b.type === "dayHeader" && b.data.day === 3)

  await send(page, SLOWER)
  const locked = block(page, "Into the hills of Sintra").and(page.locator("[data-agent-active]"))
  await expect(locked).toBeVisible({ timeout: 30_000 })
  await expect(locked.getByText("Agent is writing")).toBeVisible()
  // No edit seam while locked, and keys land nowhere.
  await expect(locked.locator(".cb-field")).toHaveCount(0)
  await locked.getByText("Into the hills of Sintra").click()
  await page.keyboard.type("XYZ")
  await page.keyboard.press("Backspace")
  await expect(locked).toContainText("Into the hills of Sintra")
  await expect(locked).not.toContainText("XY")

  await waitForIdle(request, chatId)
  const after = (await savedBlocks(request, docId)).find((b) => b.id === before?.id)
  expect(after?.data.title).toBe("Into the hills of Sintra")
  expect(after?.by).toBe("agent")
  await expect(page.locator(".cb-editor")).not.toContainText("XY")
})

test("typing fast across saves and agent writes never loses a character or moves the caret", async ({ page, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Fast typing")
  await openWorkspace(page, docId)
  await send(page, BUILD)

  const intro = paragraph(page, INTRO)
  await expect(intro).toBeVisible({ timeout: 30_000 })
  const original = (await intro.textContent()) ?? ""
  await caretAtEnd(intro)
  const words = "the quick brown fox jumps over the lazy dog and keeps on typing "
  const typed = words.repeat(4).slice(0, 200)
  for (let i = 0; i < typed.length; i += 25) {
    await page.keyboard.type(typed.slice(i, i + 25), { delay: 12 })
    // A pause longer than the save debounce: a save goes out mid-typing.
    if (i % 50 === 25) await page.waitForTimeout(500)
  }
  await expect(intro).toHaveText(original + typed)

  await waitForIdle(request, chatId)
  await page.keyboard.press("Escape")
  await expect
    .poll(async () => textOf((await savedBlocks(request, docId)).find((b) => b.type === "paragraph")?.data ?? {}))
    .toBe(original + typed)
})

test("offline in the middle of a turn: the person's edit and the agent's blocks all arrive once back online", async ({ page, context, request }) => {
  const { docId, chatId } = await newWorkspace(request, "Offline")
  await openWorkspace(page, docId)
  await send(page, BUILD)
  const intro = paragraph(page, INTRO)
  await expect(intro).toBeVisible({ timeout: 30_000 })

  await context.setOffline(true)
  await caretAtEnd(intro)
  await page.keyboard.type(" Written offline.", { delay: 20 })
  await page.keyboard.press("Escape")
  await page.waitForTimeout(3_000)
  await context.setOffline(false)

  await waitForIdle(request, chatId)
  await expect
    .poll(async () => {
      const saved = await savedBlocks(request, docId)
      return [saved.length, textOf(saved.find((b) => b.type === "paragraph")?.data ?? {}).endsWith(" Written offline.")]
    })
    .toEqual([EXPECTED, true])
  const ids = (await savedBlocks(request, docId)).map((b) => b.id)
  await expect.poll(() => editorBlockIds(page, new Set(ids))).toEqual(ids)

  await page.reload()
  await expect(paragraph(page, INTRO)).toHaveText(/ Written offline\.$/, { timeout: 60_000 })
})
