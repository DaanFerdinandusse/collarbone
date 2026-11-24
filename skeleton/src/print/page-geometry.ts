// The paper and margins of the PDF, read from the @page rule of print.css, so that switching the paper is one
// line in the stylesheet and the tests follow it.

const MM_PER_INCH = 25.4
const CSS_PX_PER_INCH = 96
const PT_PER_INCH = 72

const PAPER_MM: Record<string, [number, number]> = {
  a3: [297, 420],
  a4: [210, 297],
  a5: [148, 210],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
}

export interface PageGeometry {
  /** Paper size in millimetres, orientation applied. */
  widthMm: number
  heightMm: number
  margin: { top: number; right: number; bottom: number; left: number }
}

export function pageGeometry(printCss: string): PageGeometry {
  const rule = /@page\s*\{([^}]*)\}/.exec(printCss)?.[1]
  if (!rule) throw new Error("print.css has no @page rule")
  const size = /(?:^|;)\s*size\s*:\s*([^;]+)/.exec(rule)?.[1].trim().toLowerCase().split(/\s+/) ?? ["a4"]
  const paper = PAPER_MM[size[0]]
  if (!paper) throw new Error(`print.css: unsupported page size "${size.join(" ")}"`)
  const [w, h] = size.includes("landscape") ? [paper[1], paper[0]] : paper
  const margins = (/(?:^|;)\s*margin\s*:\s*([^;]+)/.exec(rule)?.[1].trim().split(/\s+/) ?? ["0"]).map(toMm)
  const [top, right = top, bottom = top, left = right] = margins
  return { widthMm: w, heightMm: h, margin: { top, right, bottom, left } }
}

function toMm(value: string): number {
  const match = /^(-?[\d.]+)(mm|cm|in|px|pt)?$/.exec(value)
  if (!match) throw new Error(`print.css: unsupported @page margin "${value}"`)
  const n = Number(match[1])
  switch (match[2]) {
    case "cm":
      return n * 10
    case "in":
      return n * MM_PER_INCH
    case "px":
      return (n / CSS_PX_PER_INCH) * MM_PER_INCH
    case "pt":
      return (n / PT_PER_INCH) * MM_PER_INCH
    default:
      return n
  }
}

export const mmToCssPx = (mm: number): number => (mm / MM_PER_INCH) * CSS_PX_PER_INCH
export const mmToPt = (mm: number): number => (mm / MM_PER_INCH) * PT_PER_INCH

/** The width and height of the printable area in CSS pixels. */
export function contentBox(geometry: PageGeometry): { width: number; height: number } {
  const { widthMm, heightMm, margin } = geometry
  return {
    width: mmToCssPx(widthMm - margin.left - margin.right),
    height: mmToCssPx(heightMm - margin.top - margin.bottom),
  }
}
