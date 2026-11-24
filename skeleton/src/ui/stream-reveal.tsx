import type { CSSProperties, ReactNode } from "react"

interface StreamRevealProps {
  open: boolean
  /** Skip the entrance (history rendered on load, no choreography on mount). */
  instant?: boolean
  /** Wait 150 ms before opening, so a short gap never flashes the element. */
  delayed?: boolean
  /** The parent's flex gap in rem, compensated while closed so a closed reveal leaves no hole. */
  gapRem?: number
  className?: string
  children: ReactNode
}

/** Opens from zero height into its place instead of shoving what follows (tokens.css). */
export function StreamReveal({ open, instant = false, delayed = false, gapRem, className, children }: StreamRevealProps) {
  const style = gapRem ? ({ "--stream-reveal-gap": `-${gapRem}rem` } as CSSProperties) : undefined
  return (
    <div
      className={className ? `stream-reveal ${className}` : "stream-reveal"}
      data-open={open ? "true" : "false"}
      data-instant={instant ? "" : undefined}
      data-delayed={delayed ? "" : undefined}
      aria-hidden={open ? undefined : true}
      style={style}
    >
      <div>{children}</div>
    </div>
  )
}
