// The PDF of a document: headless Chromium prints this app's own /d/[docId]/print page.
import { createPrintApi } from "@collarbone/skeleton/print"

import app from "@/collarbone.config"

export const runtime = "nodejs"
export const maxDuration = 60

export const { GET } = createPrintApi(app).routes.pdf
