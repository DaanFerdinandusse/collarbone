import type { Metadata, Viewport } from "next"
import { Cormorant_Garamond, Hanken_Grotesk, IBM_Plex_Mono, Playfair_Display } from "next/font/google"
import type { ReactNode } from "react"
import app from "../collarbone.config"
import "./globals.css"
import "@collarbone/skeleton/ui/styles.css"
import "@collarbone/skeleton/print/document.css"
import "../theme.css"

// The four faces the skeleton tokens read: display, UI, document prose and mono labels.
const display = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-display-face",
})
const sans = Hanken_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-sans-face" })
const documentFace = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-document-face",
})
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--font-mono-face" })

export const metadata: Metadata = {
  title: app.name,
  description: app.tagline ?? app.name,
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${documentFace.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
