// A model handle that can cross the workflow step boundary.
//
// WorkflowAgent hands its model to the durable model step as a step argument. A string is resolved
// with the AI Gateway inside that step, and a provider object is serialized with its resolved
// headers, which carry the API key into the durable payload. This handle serializes to its
// reference only ("anthropic/claude-opus-5-5", "mock:smoke") and resolves the real model inside the
// step from the runtime installCollarbone put on globalThis. It also loads attachment bytes there:
// a file part travels as a `collarbone-file:<id>` URL, so a 10 MB PDF is never copied into every
// step payload of the run.
//
// Must stay importable in the workflow sandbox: no server-only, no Node built-ins, no provider.

import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4GenerateResult,
  LanguageModelV4Prompt,
  LanguageModelV4StreamResult,
} from "@ai-sdk/provider"
import { WORKFLOW_DESERIALIZE, WORKFLOW_SERIALIZE } from "@workflow/serde"

import { installedRuntime } from "./runtime-global"

const FILE_SCHEME = "collarbone-file:"

export class RegistryModel implements LanguageModelV4 {
  readonly specificationVersion = "v4" as const
  readonly modelId: string
  readonly provider: string
  // Attachment URLs pass through prompt conversion untouched; doStream loads them.
  readonly supportedUrls: Record<string, RegExp[]> = { "*": [/^collarbone-file:/] }

  constructor(readonly ref: string) {
    if (ref.startsWith("mock:")) {
      this.modelId = ref.slice("mock:".length)
      this.provider = "collarbone.mock"
    } else {
      const separator = ref.indexOf("/")
      const family = separator === -1 ? ref : ref.slice(0, separator)
      this.modelId = separator === -1 ? "" : ref.slice(separator + 1)
      this.provider = [family, family === "anthropic" ? "messages" : "responses"].join(".")
    }
  }

  static [WORKFLOW_SERIALIZE](instance: RegistryModel): { ref: string } {
    return { ref: instance.ref }
  }

  static [WORKFLOW_DESERIALIZE](data: { ref: string }): RegistryModel {
    return new RegistryModel(data.ref)
  }

  private async prepare(options: LanguageModelV4CallOptions) {
    const providerModel = installedRuntime().languageModel(this.ref)
    return { providerModel, providerOptions: await withFileBytes(options) }
  }

  async doGenerate(options: LanguageModelV4CallOptions): Promise<LanguageModelV4GenerateResult> {
    const { providerModel, providerOptions } = await this.prepare(options)
    return providerModel.doGenerate(providerOptions)
  }

  async doStream(options: LanguageModelV4CallOptions): Promise<LanguageModelV4StreamResult> {
    const { providerModel, providerOptions } = await this.prepare(options)
    return providerModel.doStream(providerOptions)
  }
}

export function registryModel(ref: string): RegistryModel {
  return new RegistryModel(ref)
}

/** Replaces every `collarbone-file:<id>` file part with the stored bytes. */
export async function withFileBytes(options: LanguageModelV4CallOptions): Promise<LanguageModelV4CallOptions> {
  const prompt = options.prompt
  if (!prompt.some((message) => message.role === "user" && message.content.some(isAttachment))) return options
  const runtime = installedRuntime()
  const loaded: LanguageModelV4Prompt = []
  for (const message of prompt) {
    if (message.role !== "user") {
      loaded.push(message)
      continue
    }
    const content: typeof message.content = []
    for (const part of message.content) {
      if (!isAttachment(part)) {
        content.push(part)
        continue
      }
      const id = decodeURIComponent(attachmentUrl(part).href.slice(FILE_SCHEME.length))
      const file = await runtime.loadFile(id)
      content.push(
        file
          ? { ...part, mediaType: file.mediaType, data: { type: "data", data: file.bytes } }
          : { type: "text", text: `[The attached file ${part.filename ?? id} is no longer available.]` },
      )
    }
    loaded.push({ ...message, content })
  }
  return { ...options, prompt: loaded }
}

type UserPart = Extract<LanguageModelV4Prompt[number], { role: "user" }>["content"][number]

type FilePart = Extract<UserPart, { type: "file" }>

function isAttachment(part: UserPart): part is FilePart {
  return part.type === "file" && part.data.type === "url" && part.data.url.protocol === FILE_SCHEME
}

function attachmentUrl(part: FilePart): URL {
  if (part.data.type !== "url") throw new TypeError("Not an attachment URL.")
  return part.data.url
}
