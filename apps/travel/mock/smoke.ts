// The runtime's own probe script (AGENT_MODEL=mock:smoke, skeleton/src/testing/runtime-probe.ts).
// Message 1 writes two blocks; message 2 is a slow turn of seven writes (time to cut connections,
// restart the server or stop it); message 3 races an agent update against the person's edit.

import { defineMockScript, type MockContext, type MockStep } from "@collarbone/skeleton/testing"

const lastId = ({ outline }: MockContext): string | null => outline.at(-1)?.id ?? null
const paragraph = (text: string) => ({ type: "paragraph", text })
const append = (...blocks: object[]): MockStep => ({
  tool: "write_blocks",
  input: (ctx: MockContext) => ({ after: lastId(ctx), blocks }),
})

/** The block the probe edits while the agent waits; the agent then tries to change it. */
export const CONFLICT_TARGET = "Conflict target: the price is 480 EUR."

const slowTurn: MockStep[] = [{ say: "Writing slowly, one paragraph every few seconds." }]
for (let i = 1; i <= 7; i++) slowTurn.push({ wait: 2_500 }, append(paragraph(`Slow paragraph ${i}.`)))
slowTurn.push({ say: "The slow turn is done." })

export default defineMockScript("smoke", [
  [
    { say: "Writing a short test document." },
    append({ type: "heading", text: "Smoke test", level: 2 }, paragraph("The first paragraph of the smoke test.")),
    { say: "Done: one heading and one paragraph." },
  ],
  slowTurn,
  [
    append(paragraph(CONFLICT_TARGET)),
    { say: "Thinking about the price." },
    { wait: 6_000 },
    append(paragraph("A block written while the person edits.")),
    // Text after the write starts a new model call, so prepareStep runs before the update.
    { say: "Now the price." },
    {
      tool: "update_block",
      input: ({ outline, note }: MockContext) => ({
        id: outline.find((item) => item.text.startsWith("Conflict target"))?.id ?? "missing",
        data: {
          type: "paragraph",
          text: note ? `Agent saw the note: ${note.split("\n")[2] ?? ""}` : "Agent saw no note.",
        },
      }),
    },
    { say: "Kept your price." },
  ],
])
