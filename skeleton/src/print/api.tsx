// The read page, the print page and the PDF route for one app. Server only: it reads the document store.
// The page files import ./document.css and ./print.css (as @collarbone/skeleton/print/*.css), like the layout
// imports the shell's stylesheet.

import type { Metadata } from "next"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"

import type { AppConfig } from "../blocks/define-app"
import { createDocStore, getDb, type DocStore } from "../db"
import { documentTitle, type Doc } from "../doc"
import { DocumentView } from "./document-view"
import { PdfUnavailableError, renderPdf } from "./pdf"

export interface DocPageProps {
  params: Promise<{ docId: string }>
}

export interface PrintApi {
  routes: {
    /** app/api/docs/[docId]/pdf/route.ts; `?download=1` sends it as an attachment. */
    pdf: { GET(request: Request, context: DocPageProps): Promise<Response> }
  }
  pages: {
    /** app/d/[docId]/page.tsx */
    read(props: DocPageProps): Promise<ReactNode>
    /** app/d/[docId]/print/page.tsx */
    print(props: DocPageProps): Promise<ReactNode>
    /** generateMetadata for both pages: the document title. */
    metadata(props: DocPageProps): Promise<Metadata>
  }
  loadDoc(docId: string): Promise<Doc | null>
}

/** "Lisbon, 4 days" -> "lisbon-4-days"; never empty. */
export function pdfFileName(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "")
  return `${slug || "document"}.pdf`
}

function contentDisposition(kind: "inline" | "attachment", title: string): string {
  const name = pdfFileName(title)
  const utf8 = encodeURIComponent(`${title.trim() || "document"}.pdf`)
  return `${kind}; filename="${name}"; filename*=UTF-8''${utf8}`
}

export function createPrintApi(app: AppConfig): PrintApi {
  let store: Promise<DocStore> | null = null
  const docStore = (): Promise<DocStore> => {
    store ??= getDb().then((db) => createDocStore({ db, registry: app.registry }))
    return store
  }
  const loadDoc = async (docId: string): Promise<Doc | null> => (await docStore()).getDoc(docId)

  const page = (mode: "read" | "print") =>
    async function DocumentPage({ params }: DocPageProps): Promise<ReactNode> {
      const doc = await loadDoc((await params).docId)
      if (!doc) notFound()
      return (
        <main className={mode === "read" ? "cb-read-page" : "cb-print-page"}>
          <DocumentView doc={doc} registry={app.registry} mode={mode} />
        </main>
      )
    }

  return {
    loadDoc,
    pages: {
      read: page("read"),
      print: page("print"),
      async metadata({ params }) {
        const doc = await loadDoc((await params).docId)
        return { title: (doc && documentTitle(doc)) || app.name, robots: { index: false } }
      },
    },
    routes: {
      pdf: {
        async GET(request, { params }) {
          const { docId } = await params
          const doc = await loadDoc(docId)
          if (!doc) return new Response("Document not found.", { status: 404 })
          // Same origin as the request, so the PDF always prints this deployment's print page.
          const url = new URL(`/d/${encodeURIComponent(docId)}/print`, request.url)
          const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
          try {
            const pdf = await renderPdf({
              url: url.href,
              ...(bypass ? { headers: { "x-vercel-protection-bypass": bypass } } : {}),
            })
            const download = new URL(request.url).searchParams.get("download") === "1"
            return new Response(new Uint8Array(pdf), {
              headers: {
                "content-type": "application/pdf",
                "content-disposition": contentDisposition(download ? "attachment" : "inline", documentTitle(doc)),
                "cache-control": "no-store",
              },
            })
          } catch (error) {
            if (error instanceof PdfUnavailableError) return new Response(error.message, { status: 503 })
            console.error("[collarbone] PDF export failed", error)
            return new Response("The PDF could not be made. Try again.", { status: 500 })
          }
        },
      },
    },
  }
}
