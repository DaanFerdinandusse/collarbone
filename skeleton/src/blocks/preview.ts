// Ghost previews: a block's data while the model is still streaming it (docs/architecture.md
// section 6). The partial tool input is parsed field by field and only the fields that already
// satisfy the schema are kept, so a ghost never renders a half-valid value. Never stored.

import { z } from "zod"

import type { BlockSchema } from "./define-block"

export interface BlockPreview {
  /** The fields that already parse, in their parsed form. */
  data: Record<string, unknown>
  /** True when the whole object parses: the block is ready to be committed. */
  complete: boolean
}

/** Unwraps optional, nullable and default wrappers to reach an array schema, if there is one. */
function arrayElement(schema: z.ZodType): z.ZodType | null {
  let current: z.ZodType = schema
  while (current instanceof z.ZodOptional || current instanceof z.ZodNullable || current instanceof z.ZodDefault) {
    current = current.unwrap() as z.ZodType
  }
  return current instanceof z.ZodArray ? (current.element as z.ZodType) : null
}

export function previewData(schema: BlockSchema, partial: unknown): BlockPreview {
  if (partial === null || typeof partial !== "object" || Array.isArray(partial)) return { data: {}, complete: false }
  const whole = schema.safeParse(partial)
  if (whole.success) return { data: whole.data, complete: true }

  const input = partial as Record<string, unknown>
  const data: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(schema.shape as Record<string, z.ZodType>)) {
    if (!Object.prototype.hasOwnProperty.call(input, key) || input[key] === undefined) continue
    const value = input[key]
    const parsed = field.safeParse(value)
    if (parsed.success) {
      data[key] = parsed.data
      continue
    }
    // A list that is still streaming: keep the items that are already complete.
    const element = arrayElement(field)
    if (element && Array.isArray(value)) {
      const items: unknown[] = []
      for (const item of value) {
        const one = element.safeParse(item)
        if (!one.success) break
        items.push(one.data)
      }
      if (items.length > 0) data[key] = items
    }
  }
  return { data, complete: false }
}
