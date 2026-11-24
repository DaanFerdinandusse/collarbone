import { Home } from "@collarbone/skeleton/ui"
import { redirect } from "next/navigation"
import app from "../collarbone.config"
import { api } from "../collarbone.server"

// The list of documents changes on every visit.
export const dynamic = "force-dynamic"

async function create() {
  "use server"
  const { docId } = await api.createWorkspace()
  redirect(`/w/${encodeURIComponent(docId)}`)
}

export default async function HomePage() {
  return <Home app={app} workspaces={await api.listWorkspaces()} create={create} />
}
