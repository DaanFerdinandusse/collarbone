// The shared read page: the document without the editor.
import "@collarbone/skeleton/print/document.css"
import "@collarbone/skeleton/print/print.css"
import { createPrintApi } from "@collarbone/skeleton/print"

import app from "@/collarbone.config"

const { pages } = createPrintApi(app)

export default pages.read
export const generateMetadata = pages.metadata
