"use client"

// <DocumentEditor session registry view /> (docs/architecture.md section 13). BlockNote runs in the
// browser only, so the server render and the first client render show the document's read render,
// and the editor takes over in place once its code has loaded.

import "@blocknote/mantine/style.css"
import "./editor.css"

import { lazy, Suspense, useSyncExternalStore } from "react"

import type { Registry } from "../blocks/registry"
import type { DocumentSession } from "../client/types"
import { DocumentView } from "../print/document-view"

export interface DocumentEditorProps {
  session: DocumentSession
  registry: Registry
  view: "desktop" | "mobile"
}

const BlockNoteDocumentEditor = lazy(() => import("./blocknote-editor"))

const subscribeNothing = () => () => {}

export function DocumentEditor(props: DocumentEditorProps) {
  const inBrowser = useSyncExternalStore(subscribeNothing, () => true, () => false)
  const fallback = (
    <div className="cb-editor-loading" data-view={props.view}>
      <DocumentView doc={props.session.doc} registry={props.registry} mode="read" />
    </div>
  )
  if (!inBrowser) return fallback
  return (
    <Suspense fallback={fallback}>
      <BlockNoteDocumentEditor {...props} />
    </Suspense>
  )
}
