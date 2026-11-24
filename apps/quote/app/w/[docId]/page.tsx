import { notFound } from "next/navigation"
import { api } from "../../../collarbone.server"
import { AppWorkspace } from "./app-workspace"

export default async function WorkspacePage({ params }: { params: Promise<{ docId: string }> }) {
  const snapshot = await api.loadWorkspace((await params).docId)
  if (!snapshot) notFound()
  return <AppWorkspace snapshot={snapshot} />
}
