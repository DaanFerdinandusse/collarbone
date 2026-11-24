// Runs one pdf-pagination property over random documents of one target and reports a failure briefly: what
// broke, the shrunk document, how to replay it, and where the PDF was saved.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import fc from "fast-check"

import { appTargets, REPO_ROOT, samplesTarget, SKELETON_SRC, type Target } from "../blocks/contract/targets"
import { pageGeometry, type PageGeometry } from "./page-geometry"
import { describeCase, openCasePrinter, pdfCaseArb, type PrintedCase } from "./pdf-case"

/** The skeleton's sample blocks (unless APP names one app) and every app. */
export async function pdfTargets(): Promise<Target[]> {
  const apps = await appTargets()
  return process.env.APP || process.env.COLLARBONE_APP ? apps : [samplesTarget(), ...apps]
}

export const printGeometry = (): PageGeometry => pageGeometry(readFileSync(join(SKELETON_SRC, "print/print.css"), "utf8"))

/**
 * Documents per property and target: 400, so the suite (3 properties x 2 targets, files in parallel on one
 * Chromium) takes about a minute on a laptop; each document is one PDF of up to 40 blocks. A 2000-run pass
 * found nothing more. PDF_RUNS overrides it (keep it at 100 or more), PDF_SEED replays a reported failure.
 */
export function pdfRunOptions(): { numRuns: number; seed?: number } {
  const runs = Number(process.env.PDF_RUNS)
  const seed = Number(process.env.PDF_SEED)
  return {
    numRuns: Number.isInteger(runs) && runs > 0 ? runs : 400,
    ...(process.env.PDF_SEED && Number.isInteger(seed) ? { seed } : {}),
  }
}

class Violation extends Error {
  constructor(
    readonly lines: string[],
    readonly printed: PrintedCase,
  ) {
    super(lines.join("\n"))
  }
}

export type PdfCheck = (printed: PrintedCase, geometry: PageGeometry) => string[]

/** Null when every generated document keeps the property; otherwise the report. */
export async function checkPdfProperty(target: Target, property: string, check: PdfCheck): Promise<string | null> {
  const geometry = printGeometry()
  const printer = await openCasePrinter(target, geometry)
  try {
    const result = await fc.check(
      fc.asyncProperty(pdfCaseArb(target), async (pdfCase) => {
        const printed = await printer.print(pdfCase)
        const lines = check(printed, geometry)
        if (lines.length) throw new Violation(lines, printed)
      }),
      pdfRunOptions(),
    )
    if (!result.failed) return null
    const error = result.errorInstance
    const [pdfCase] = result.counterexample ?? []
    if (!(error instanceof Violation) || !pdfCase) return `${target.name}: ${String(error ?? "property failed")}`
    const dir = join(REPO_ROOT, "test-results", "pdf")
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `${target.name}-${property}.pdf`)
    writeFileSync(file, error.printed.pdf)
    return [
      `${target.name}: ${error.lines.slice(0, 3).join("; ")}${error.lines.length > 3 ? ` (and ${error.lines.length - 3} more)` : ""}`,
      `  document: ${describeCase(pdfCase)}`,
      `  replay: PDF_SEED=${result.seed}; PDF saved to ${file}`,
    ].join("\n")
  } finally {
    await printer.close()
  }
}

export function assertPdfKept(report: string | null): void {
  if (!report) return
  const error = new Error(report)
  error.name = "PdfPaginationFailure"
  error.stack = `PdfPaginationFailure: ${report}`
  throw error
}
