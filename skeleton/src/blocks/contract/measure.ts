// What the browser measures for one block. The in-page code is a plain script string, so no compiler helper
// can sneak into it; it installs window.__cbMeasure(html, widths).

/** One rendering of a block inside a document container of a given width. */
export interface FrameReport {
  width: number
  /** False when the document view rendered no wrapper for the block (an empty block). */
  rendered: boolean
  /** The block's visible text, whitespace collapsed. */
  text: string
  /** True when the wrapper shows no text and no media. */
  blank: boolean
  /** Elements that leave the container or clip their text. */
  overflow: string[]
  /** Inputs, contenteditable elements and placeholder attributes. */
  editables: string[]
  /** Every visible [data-field] element: its path and whether it shows anything. */
  fields: { path: string; empty: boolean; element: string }[]
}

export const MEASURE_SCRIPT = String.raw`
(() => {
  const MEDIA = "img[src]:not([src='']), svg, video, canvas, picture, iframe, object"
  const hasMedia = (el) => el.matches(MEDIA) || el.querySelector(MEDIA) !== null
  const isPrint = () => matchMedia("print").matches

  const describe = (el) => {
    const tag = el.tagName.toLowerCase()
    const classes = [...el.classList].filter((c) => !c.startsWith("cb-")).slice(0, 2)
    const field = el.getAttribute("data-field")
    const text = (el.innerText || "").replace(/\s+/g, " ").trim()
    const snippet = text.length > 24 ? text.slice(0, 24) + "..." : text
    return "<" + tag + classes.map((c) => "." + c).join("") + (field ? " data-field=" + field : "") + ">" +
      (snippet ? ' "' + snippet + '"' : "")
  }

  const clipsText = (el, style) => {
    const x = style.overflowX
    const clipping = x === "hidden" || x === "clip" || (isPrint() && (x === "auto" || x === "scroll"))
    return clipping && el.scrollWidth > el.clientWidth + 1 && (el.innerText || "").trim() !== ""
  }

  const inspect = (frame, width) => {
    const block = frame.querySelector("[data-block-id]")
    const empty = { width, rendered: false, text: "", blank: true, overflow: [], editables: [], fields: [] }
    if (!block) return empty
    const box = frame.querySelector(".cb-doc").getBoundingClientRect()
    const overflow = []
    for (const el of [block, ...block.querySelectorAll("*")]) {
      if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue
      const style = getComputedStyle(el)
      if (style.display === "contents" || style.visibility === "hidden" || el.getClientRects().length === 0) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      if (r.left < box.left - 1 || r.right > box.right + 1) {
        overflow.push(describe(el) + " spans " + Math.round(r.left - box.left) + ".." + Math.round(r.right - box.left) + "px of " + width + "px")
      } else if (clipsText(el, style)) {
        overflow.push(describe(el) + " clips its text (overflow-x: " + style.overflowX + ", content " + el.scrollWidth + "px in " + el.clientWidth + "px)")
      }
      if (overflow.length >= 5) break
    }
    // Text that runs out of its own element (white-space: nowrap) leaves no trace in element boxes.
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let node = walker.nextNode(); node && overflow.length < 5; node = walker.nextNode()) {
      if (!node.textContent.trim() || node.parentElement.closest("style, script")) continue
      range.selectNodeContents(node)
      const r = range.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      if (r.left < box.left - 1 || r.right > box.right + 1) {
        const line = describe(node.parentElement) + " text spans " + Math.round(r.left - box.left) + ".." + Math.round(r.right - box.left) + "px of " + width + "px"
        if (!overflow.includes(line)) overflow.push(line)
      }
    }
    const editables = [...block.querySelectorAll("input, textarea, select, [contenteditable]:not([contenteditable='false']), [placeholder]")].map(describe)
    const fields = [...block.querySelectorAll("[data-field]")]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({ path: el.getAttribute("data-field"), empty: (el.innerText || "").trim() === "" && !hasMedia(el), element: describe(el) }))
    const text = (block.innerText || "").replace(/\s+/g, " ").trim()
    return { width, rendered: true, text, blank: text === "" && !hasMedia(block), overflow, editables, fields }
  }

  window.__cbMeasure = async (html, widths) => {
    const root = document.getElementById("cb-root")
    root.innerHTML = widths.map((w) => '<div class="cb-frame" style="width:' + w + 'px">' + html + "</div>").join("")
    // Lazy images never load in a background tab, so every image loads now; nothing waits longer than 5 s.
    const images = [...root.querySelectorAll("img")]
    for (const img of images) img.loading = "eager"
    const loaded = Promise.all(images.map((img) => img.decode().catch(() => undefined)))
    await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, 5000))])
    return [...root.children].map((frame, i) => inspect(frame, widths[i]))
  }
})()
`
