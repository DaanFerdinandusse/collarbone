import type { AnyBlockDefinition } from "./define-block"
import { createRegistry, type Registry } from "./registry"

export interface AppAgentConfig {
  /** Who the agent is, one or two sentences; opens the system prompt. */
  role: string
  /** How to write this app's document; follows the role in the system prompt. */
  instructions: string
}

/**
 * App theme: overrides of document roles and fonts only, as CSS custom properties
 * (for example `{ "--font-doc": "Fraunces, serif" }`). Agent-work colours are never themed.
 */
export interface AppTheme {
  tokens?: Readonly<Record<`--${string}`, string>>
}

export interface AppDefinition {
  name: string
  agent: AppAgentConfig
  blocks: readonly AnyBlockDefinition[]
  theme?: AppTheme
}

export interface AppConfig extends AppDefinition {
  /** Built once, when the config module is imported, so a broken block fails at startup. */
  registry: Registry
}

export function defineApp(definition: AppDefinition): AppConfig {
  if (!definition.name?.trim()) throw new Error("defineApp: name is required.")
  return { ...definition, registry: createRegistry(definition.blocks) }
}
