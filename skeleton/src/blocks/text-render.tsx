// Read-only renders of the built-in text blocks, styled by print/document.css (the document typography the
// editor shares). List items are rendered by the document view, which groups consecutive items into lists.

import type { ReactNode } from "react"

import { inlineText, type InlineContent, type StyledText, type TextBlockType } from "../doc/text"

// Same rule as the text schema; checked again here because a render must never emit an unsafe href.
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i

interface TextData {
  text?: readonly InlineContent[]
  level?: 1 | 2 | 3
}

function Styled({ run }: { run: StyledText }): ReactNode {
  let node: ReactNode = run.text
  if (run.styles.code) node = <code>{node}</code>
  if (run.styles.strike) node = <s>{node}</s>
  if (run.styles.underline) node = <u>{node}</u>
  if (run.styles.italic) node = <em>{node}</em>
  if (run.styles.bold) node = <strong>{node}</strong>
  return node
}

/** Inline content with its marks; links only with a safe scheme, external ones open in a new tab. */
export function InlineText({ content }: { content: readonly InlineContent[] }): ReactNode {
  return content.map((node, index) => {
    if (node.type === "text") return <Styled key={index} run={node} />
    const runs = node.content.map((run, runIndex) => <Styled key={runIndex} run={run} />)
    if (!SAFE_HREF.test(node.href)) return <span key={index}>{runs}</span>
    const external = /^https?:/i.test(node.href)
    return (
      <a
        key={index}
        className="cb-link"
        href={node.href}
        {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}
      >
        {runs}
      </a>
    )
  })
}

/** True when a text block has nothing to show; a divider is never empty. */
export function isEmptyTextBlock(type: TextBlockType, data: unknown): boolean {
  if (type === "divider") return false
  const text = (data as TextData | null)?.text
  return !text || inlineText(text).trim() === ""
}

/** The element of one non-list text block (paragraph, heading, quote, divider). */
export function TextBlockBody({ type, data }: { type: Exclude<TextBlockType, "bullet" | "numbered">; data: unknown }): ReactNode {
  const { text = [], level = 2 } = (data ?? {}) as TextData
  switch (type) {
    case "divider":
      return <hr className="cb-hr" />
    case "quote":
      return (
        <blockquote className="cb-quote">
          <p>
            <InlineText content={text} />
          </p>
        </blockquote>
      )
    case "heading": {
      const Tag = (["h1", "h2", "h3"] as const)[level - 1]
      return (
        <Tag className={`cb-h cb-h${level}`}>
          <InlineText content={text} />
        </Tag>
      )
    }
    case "paragraph":
      return (
        <p className="cb-p">
          <InlineText content={text} />
        </p>
      )
  }
}
