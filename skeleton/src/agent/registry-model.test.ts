import type { LanguageModelV4, LanguageModelV4CallOptions } from "@ai-sdk/provider"
import type { UIMessage } from "ai"
import { convertToLanguageModelPrompt, standardizePrompt } from "ai/internal"
import { WORKFLOW_DESERIALIZE, WORKFLOW_SERIALIZE } from "@workflow/serde"
import { afterEach, describe, expect, test } from "vitest"

import { createRegistry } from "../blocks/registry"
import { fileUrl, toModelHistory } from "./messages"
import { RegistryModel, withFileBytes } from "./registry-model"
import { setRuntime } from "./runtime-global"

const app = { name: "Test", agent: { role: "r", instructions: "i" }, blocks: [], registry: createRegistry([]) }
const bytes = new Uint8Array([37, 80, 68, 70])

function install(model?: LanguageModelV4) {
  setRuntime({
    app,
    languageModel: () => model ?? ({} as LanguageModelV4),
    loadDoc: async () => null,
    loadFile: async (id) => (id === "f1" ? { mediaType: "application/pdf", bytes } : null),
  })
}

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("collarbone.runtime")]
})

describe("RegistryModel", () => {
  test("serializes to its reference only, so no key enters a step payload", () => {
    const model = new RegistryModel("anthropic/claude-opus-5-5")
    const data = RegistryModel[WORKFLOW_SERIALIZE](model)
    expect(data).toEqual({ ref: "anthropic/claude-opus-5-5" })
    expect(RegistryModel[WORKFLOW_DESERIALIZE](data)).toMatchObject({ provider: "anthropic.messages", modelId: "claude-opus-5-5" })
    expect(new RegistryModel("mock:smoke")).toMatchObject({ provider: "collarbone.mock", modelId: "smoke" })
  })

  test("an attachment travels as a collarbone-file URL and becomes bytes inside the model step", async () => {
    install()
    const message: UIMessage = {
      id: "u1",
      role: "user",
      parts: [
        { type: "file", mediaType: "application/pdf", url: fileUrl("f1"), filename: "quote.pdf" },
        { type: "file", mediaType: "image/png", url: fileUrl("gone"), filename: "lost.png" },
        { type: "text", text: "Read this." },
      ],
    }
    const messages = await toModelHistory([message])
    // What WorkflowAgent does in the workflow body: no download, URLs stay URLs.
    const standard = await standardizePrompt({ messages })
    const prompt = await convertToLanguageModelPrompt({
      prompt: standard,
      supportedUrls: {},
      download: async (requests) => requests.map(() => null),
    })
    const loaded = await withFileBytes({ prompt } as LanguageModelV4CallOptions)
    const content = loaded.prompt[0].content as { type: string; data?: unknown; text?: string }[]
    expect(content[0]).toMatchObject({ type: "file", mediaType: "application/pdf", data: { type: "data", data: bytes } })
    expect(content[1]).toMatchObject({ type: "text", text: "[The attached file lost.png is no longer available.]" })
    expect(content[2]).toMatchObject({ type: "text", text: "Read this." })
  })

  test("resolves the model through the installed runtime", async () => {
    let received: LanguageModelV4CallOptions | undefined
    install({
      specificationVersion: "v4",
      provider: "p",
      modelId: "m",
      supportedUrls: {},
      doGenerate: async () => {
        throw new Error("unused")
      },
      doStream: async (options) => {
        received = options
        return { stream: new ReadableStream() }
      },
    })
    await new RegistryModel("mock:x").doStream({ prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }] })
    expect(received?.prompt).toHaveLength(1)
  })
})
