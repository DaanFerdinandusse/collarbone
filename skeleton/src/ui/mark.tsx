// The Collarbone mark: two shallow curves meeting in the middle, like a collarbone.
// Inline SVG in currentColor, so it takes the ink of wherever it sits.

interface MarkProps {
  size?: number
  className?: string
  /** A label makes the mark an image for screen readers; without one it is decorative. */
  label?: string
}

export function CollarboneMark({ size = 24, className, label }: MarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path
        d="M2.5 8.6C4.6 7.9 6.4 10.6 8.6 11.6 9.9 12.2 11 12.5 12 12.9 13 12.5 14.1 12.2 15.4 11.6 17.6 10.6 19.4 7.9 21.5 8.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The agent's identity disc: the mark on the work wash, the same in every app. */
export function AgentMark({ size = 24 }: { size?: number }) {
  return (
    <span className="cb-agent-mark" style={{ width: size, height: size }} aria-hidden>
      <CollarboneMark size={Math.round(size * 0.72)} />
    </span>
  )
}

/** Mark and word, for the shell's own name. */
export function Wordmark() {
  return (
    <span className="cb-wordmark">
      <CollarboneMark size={20} />
      <span>Collarbone</span>
    </span>
  )
}
