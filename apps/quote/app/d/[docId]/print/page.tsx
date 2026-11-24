// The print page: what the PDF route prints.
import "@collarbone/skeleton/print/document.css"
import "@collarbone/skeleton/print/print.css"
import { createPrintApi } from "@collarbone/skeleton/print"

import app from "@/collarbone.config"

const { pages } = createPrintApi(app)

export default pages.print
export const generateMetadata = pages.metadata
