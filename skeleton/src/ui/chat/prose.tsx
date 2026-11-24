import type { ReactNode } from "react"

// The agent's chat prose is short: paragraphs, simple lists, bold, italic, code and links.
// A small reader for exactly that, so a half-streamed "**" never shows a broken layout.

type Block = { kind: "p"; text: string } | { kind: "ul" | "ol"; items: string[] }

const BULLET = /^\s*[-*•]\s+/
const NUMBER = /^\s*\d+[.)]\s+/
const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  for (const chunk of text.split(/\n{2,}/)) {
    const lines = chunk.split("\n").filter((line) => line.trim() !== "")
    if (!lines.length) continue
    if (lines.every((line) => BULLET.test(line))) {
      blocks.push({ kind: "ul", items: lines.map((line) => line.replace(BULLET, "")) })
    } else if (lines.every((line) => NUMBER.test(line))) {
      blocks.push({ kind: "ol", items: lines.map((line) => line.replace(NUMBER, "")) })
    } else {
      blocks.push({ kind: "p", text: lines.join("\n") })
    }
  }
  return blocks
}

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((piece, i) => {
    if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4) return <strong key={i}>{piece.slice(2, -2)}</strong>
    if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2) return <code key={i}>{piece.slice(1, -1)}</code>
    if (piece.startsWith("[")) {
      const match = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(piece)
      if (match) {
        return (
          <a key={i} href={match[2]} target="_blank" rel="noreferrer">
            {match[1]}
          </a>
        )
      }
    }
    if (piece.startsWith("*") && piece.endsWith("*") && piece.length > 2) return <em key={i}>{piece.slice(1, -1)}</em>
    return piece
  })
}

export function Prose({ text }: { text: string }) {
  return (
    <div className="cb-prose">
      {parseBlocks(text).map((block, i) => {
        if (block.kind === "p") return <p key={i}>{inline(block.text)}</p>
        const items = block.items.map((item, j) => <li key={j}>{inline(item)}</li>)
        return block.kind === "ul" ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>
      })}
    </div>
  )
}
