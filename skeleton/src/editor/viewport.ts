// Keeping the person's place while the document changes under them (promise 4), and the follow camera.

/** The element that scrolls the document: the dock's stage, or the phone frame in Mobile view. */
export function scrollParent(el: HTMLElement): HTMLElement {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    if (overflowY === "auto" || overflowY === "scroll") return node
  }
  return (el.ownerDocument.scrollingElement as HTMLElement | null) ?? el.ownerDocument.documentElement
}

interface Anchor {
  el: Element
  top: number
}

/**
 * The element whose screen position must not move: the block holding the caret when it is in view,
 * otherwise the first block at the top of the view.
 */
export function captureAnchor(root: HTMLElement, container: HTMLElement): Anchor | null {
  const view = container.getBoundingClientRect()
  const selection = root.ownerDocument.getSelection()
  const caretNode = selection?.anchorNode
  const caretBlock = caretNode && root.contains(caretNode) ? (caretNode instanceof Element ? caretNode : caretNode.parentElement)?.closest(".bn-block-outer") : null
  if (caretBlock) {
    const rect = caretBlock.getBoundingClientRect()
    if (rect.bottom > view.top && rect.top < view.bottom) return { el: caretBlock, top: rect.top }
  }
  for (const el of root.querySelectorAll(".bn-block-outer")) {
    const rect = el.getBoundingClientRect()
    if (rect.bottom > view.top + 1) return { el, top: rect.top }
  }
  return null
}

export function restoreAnchor(anchor: Anchor | null, container: HTMLElement): void {
  if (!anchor || !anchor.el.isConnected) return
  const moved = anchor.el.getBoundingClientRect().top - anchor.top
  if (Math.abs(moved) > 0.5) container.scrollTop += moved
}

/** True when the element's bottom edge is within the container's view (or the element is taller). */
export function inView(el: Element, container: HTMLElement): boolean {
  const view = container.getBoundingClientRect()
  const rect = el.getBoundingClientRect()
  return rect.bottom > view.top && rect.top < view.bottom
}

const FOLLOW_MARGIN = 96

/** Scrolls just enough to show the element's bottom edge with some air below it. */
export function bringIntoView(el: Element, container: HTMLElement): void {
  const view = container.getBoundingClientRect()
  const rect = el.getBoundingClientRect()
  const below = rect.bottom + FOLLOW_MARGIN - view.bottom
  const above = view.top - rect.top
  if (below > 0) {
    // Never push the element's top out of view to show its bottom.
    const delta = Math.min(below, Math.max(0, rect.top - view.top - 24))
    if (delta > 0) container.scrollBy({ top: delta, behavior: delta > 480 ? "auto" : "smooth" })
  } else if (above > 0) {
    container.scrollBy({ top: -above - 24, behavior: "smooth" })
  }
}
