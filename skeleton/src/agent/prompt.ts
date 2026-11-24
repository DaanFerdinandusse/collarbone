// The agent's system prompt and the note prepareStep adds when the person changed the document.
// Pure: the load step builds the prompt from the app config, the workflow never imports the app.

import { documentOutline, outlineLine } from "../doc/outline"
import type { ChangesSinceSeen } from "../doc/seen"
import type { Doc } from "../doc/types"

export const CHANGES_NOTE_TAG = "document_changes"

const WORKING_RULES = `How you work on the document:
- The document is a flat list of blocks. Every block has an id, a type and a revision (v). You see them in the outline below and in read_document.
- Write new blocks with write_blocks, after a block id, or null for the top. Write in reading order, in small steps: at most 4 blocks per call, then the next call for the next part. Never put a whole document or a whole day in one call. The person watches the document fill in and can only edit a block once its call has landed.
- Change a block with update_block. Send its complete new content with its type; the type cannot change (remove it and write a new block instead).
- remove_block and move_block take block ids from the outline. Never invent ids.
- The person edits the same document while you work, and the person always wins. When a change of yours is rejected because the person edited that block, keep the person's version and say so in one short line, for example "Kept your price: 520 EUR". Read the document again before you change a block the person touched.
- Keep the chat short: the document is the work.`

export function buildSystemPrompt({
  role,
  instructions,
  catalog,
  doc,
}: {
  role: string
  instructions: string
  catalog: string
  doc: Doc
}): string {
  return [role.trim(), instructions.trim(), WORKING_RULES, catalog, `The document now:\n${documentOutline(doc)}`].join("\n\n")
}

/** The note for the next model step, or null when the person changed nothing new. */
export function changesNote(changes: ChangesSinceSeen): string | null {
  const lines = [
    ...changes.changed.map((block) => `- changed: ${outlineLine(block)}`),
    ...changes.added.map((block) => `- added: ${outlineLine(block)}`),
    ...changes.removed.map((id) => `- removed: ${id}`),
  ]
  if (lines.length === 0) return null
  return [
    `<${CHANGES_NOTE_TAG}>`,
    "The person changed the document since your last step:",
    ...lines,
    "Call read_document before you change these blocks; a change to a revision you have not read is rejected.",
    `</${CHANGES_NOTE_TAG}>`,
  ].join("\n")
}
