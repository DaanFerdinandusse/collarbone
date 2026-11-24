// Shared steps for the editing end-to-end tests: workspaces through the API, the editor in the page.
import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test"

import travelDemo from "../mock/travel-demo"

export interface SavedBlock {
  id: string
  type: string
  data: Record<string, unknown>
  v: number
  by: "agent" | "human"
}

/** How many blocks turn 1 of the demo script writes, read from the script itself. */
export function turnOneBlockCount(): number {
  return travelDemo.turns[0].reduce((count, step) => {
    if (!("tool" in step) || step.tool !== "write_blocks") return count
    const input = (typeof step.input === "function" ? step.input({ outline: [], note: null }) : step.input) as { blocks: unknown[] }
    return count + input.blocks.length
  }, 0)
}

export async function newWorkspace(request: APIRequestContext, title: string): Promise<{ docId: string; chatId: string }> {
  const response = await request.post("/api/workspaces", { data: { title } })
  expect(response.status()).toBe(201)
  return (await response.json()) as { docId: string; chatId: string }
}

export async function openWorkspace(page: Page, docId: string): Promise<void> {
  await page.goto(`/w/${docId}`)
  await expect(page.locator(".cb-editor .bn-editor")).toBeVisible({ timeout: 60_000 })
}

export async function send(page: Page, text: string): Promise<void> {
  const box = page.getByPlaceholder(/Describe the document|Ask for a change/)
  await box.fill(text)
  await box.press("Enter")
}

export async function savedBlocks(request: APIRequestContext, docId: string): Promise<SavedBlock[]> {
  const response = await request.get(`/api/docs/${docId}`)
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { doc: { blocks: SavedBlock[] } }).doc.blocks
}

/** The turn is over on the server: no active run. */
export async function waitForIdle(request: APIRequestContext, chatId: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const body = (await (await request.get(`/api/chats/${chatId}`)).json()) as { status: string; activeRunId: string | null }
        return body.status === "idle" && body.activeRunId === null
      },
      { timeout: 120_000, intervals: [500] },
    )
    .toBe(true)
}

/** Ids of the real blocks the editor shows, in order (ghosts are not blocks). */
export async function editorBlockIds(page: Page, known: ReadonlySet<string>): Promise<string[]> {
  const ids = await page.locator(".cb-editor .bn-block-outer").evaluateAll((els) => els.map((el) => el.getAttribute("data-id") ?? ""))
  return ids.filter((id) => known.has(id))
}

export function textOf(data: Record<string, unknown>): string {
  const text = data.text as { text?: string; content?: { text: string }[] }[] | undefined
  return (text ?? []).map((node) => node.text ?? node.content?.map((run) => run.text).join("") ?? "").join("")
}

export function paragraph(page: Page, startsWith: string): Locator {
  return page.locator('.cb-editor [data-content-type="paragraph"] .bn-inline-content', { hasText: startsWith }).first()
}

/** Puts the caret at the very end of an inline text (a paragraph or a field). */
export async function caretAtEnd(target: Locator): Promise<void> {
  await target.click()
  await target.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
}

/** Focuses a custom block's field with the caret at its end, without a click (the block may be moving). */
export async function focusFieldEnd(target: Locator): Promise<void> {
  await target.evaluate((el: HTMLElement) => {
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
}

export function field(page: Page, text: string): Locator {
  return page.locator(".cb-editor .cb-field", { hasText: text }).first()
}

export function block(page: Page, hasText: string): Locator {
  return page.locator(".cb-editor .bn-block-outer", { hasText }).first()
}

export const INTRO = "Anna and Tom, this is the trip"
