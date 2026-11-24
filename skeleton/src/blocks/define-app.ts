import type { AnyBlockDefinition } from "./define-block"
import { createRegistry, type Registry } from "./registry"

// The app theme is not configured here: it is apps/<app>/theme.css, imported by the app layout
// after the skeleton tokens (contract section 13).

export interface AppAgentConfig {
  /** Who the agent is, one or two sentences; opens the system prompt. */
  role: string
  /** How to write this app's document; follows the role in the system prompt. */
  instructions: string
  /** Two or three opening requests the empty chat offers as one-click starters. */
  starters?: readonly string[]
}

export interface AppDefinition {
  name: string
  /** One line under the name on the home page. */
  tagline?: string
  agent: AppAgentConfig
  blocks: readonly AnyBlockDefinition[]
}

export interface AppConfig extends AppDefinition {
  /** Built once, when the config module is imported, so a broken block fails at startup. */
  registry: Registry
}

export function defineApp(definition: AppDefinition): AppConfig {
  if (!definition.name?.trim()) throw new Error("defineApp: name is required.")
  return { ...definition, registry: createRegistry(definition.blocks) }
}
