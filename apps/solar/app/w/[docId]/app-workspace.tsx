"use client"

// The app config holds block renders and schemas, which cannot cross from the server page to the
// client; this one-line client module hands it to the skeleton's workspace instead.
import { Workspace, type WorkspaceSnapshot } from "@collarbone/skeleton/ui"
import app from "../../../collarbone.config"

export function AppWorkspace({ snapshot }: { snapshot: WorkspaceSnapshot }) {
  return <Workspace app={app} snapshot={snapshot} />
}
