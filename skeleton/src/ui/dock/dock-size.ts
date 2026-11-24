// Artifact dock geometry. Pure, so the drag, the keyboard and a window resize share one clamp.

/** Each pane keeps at least this share of the row. */
export const MIN_PANE_RATIO = 0.2
/** The dock's share of the row before the person drags it: the document is the centrepiece. */
export const DEFAULT_DOCK_RATIO = 0.58
/** Width of the collapsed dock. */
export const DOCK_RAIL_WIDTH = 48
/** Below this row width the dock becomes a full-screen overlay. */
export const OVERLAY_BREAKPOINT = 1024
/** One arrow-key step on the resize handle; Shift moves four steps. */
export const KEY_STEP = 24

/** Clamps a dock width so both the chat and the dock keep at least 20% of the row. */
export function clampDockWidth(width: number, rowWidth: number): number {
  if (!(rowWidth > 0)) return 0
  const min = rowWidth * MIN_PANE_RATIO
  const max = Math.max(min, rowWidth - rowWidth * MIN_PANE_RATIO)
  if (!Number.isFinite(width)) return Math.round(rowWidth * DEFAULT_DOCK_RATIO)
  return Math.round(Math.min(Math.max(width, min), max))
}

/** The dock width for a stored ratio (or the default), clamped to the row. */
export function dockWidthFromRatio(ratio: number | null, rowWidth: number): number {
  const usable = ratio !== null && Number.isFinite(ratio) && ratio > 0 && ratio < 1 ? ratio : DEFAULT_DOCK_RATIO
  return clampDockWidth(rowWidth * usable, rowWidth)
}

/** The dock sits on the right: its width is the distance from the pointer to the row's right edge. */
export function dockWidthFromPointer(clientX: number, rowRight: number, rowWidth: number): number {
  return clampDockWidth(rowRight - clientX, rowWidth)
}

/**
 * The resize handle is a separator whose value is the chat's share, so ArrowLeft moves the handle
 * left (wider dock) and ArrowRight moves it right. Returns null for keys the handle ignores.
 */
export function dockWidthForKey(
  key: string,
  width: number,
  rowWidth: number,
  shift = false,
): number | null {
  const step = KEY_STEP * (shift ? 4 : 1)
  switch (key) {
    case "ArrowLeft":
      return clampDockWidth(width + step, rowWidth)
    case "ArrowRight":
      return clampDockWidth(width - step, rowWidth)
    // Home and End are the separator's min and max: the smallest and the largest chat share.
    case "Home":
      return clampDockWidth(rowWidth, rowWidth)
    case "End":
      return clampDockWidth(0, rowWidth)
    default:
      return null
  }
}

/** The chat's share of the row in percent, for the separator's aria-valuenow. */
export function chatPercent(dockWidth: number, rowWidth: number): number {
  if (!(rowWidth > 0)) return 50
  return Math.round(((rowWidth - dockWidth) / rowWidth) * 100)
}
