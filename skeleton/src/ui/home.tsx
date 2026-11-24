import { ArrowUpRight } from "lucide-react"
import type { AppConfig } from "../blocks/define-app"
import { Wordmark } from "./mark"
import { NewDocumentButton } from "./new-document-button"
import { relativeTime } from "./time"
import type { WorkspaceSummary } from "./types"

interface HomeProps {
  app: Pick<AppConfig, "name" | "tagline">
  workspaces: readonly WorkspaceSummary[]
  /** A server action that creates a workspace and navigates to it. */
  create(): Promise<void>
}

/** The start page: the app's name and one line, "New document", and the recent documents. Server-rendered. */
export function Home({ app, workspaces, create }: HomeProps) {
  const now = new Date()
  return (
    <div className="cb-home">
      <header className="cb-home-top">
        <Wordmark />
      </header>
      <main className="cb-home-main">
        <section className="cb-home-intro">
          <h1 className="cb-home-name">{app.name}</h1>
          <p className="cb-home-line">{app.tagline ?? "One document, written with an agent."}</p>
          <form action={create}>
            <NewDocumentButton />
          </form>
        </section>
        <section className="cb-home-recent" aria-labelledby="cb-recent-label">
          <h2 className="cb-label" id="cb-recent-label">
            Recent documents
          </h2>
          {workspaces.length === 0 ? (
            <p className="cb-home-none">Nothing yet. A new document starts with one sentence.</p>
          ) : (
            <ul className="cb-recent">
              {workspaces.map((workspace) => (
                <li key={workspace.docId}>
                  <a className="cb-recent-row" href={`/w/${encodeURIComponent(workspace.docId)}`}>
                    <span className="cb-recent-title">{workspace.title.trim() || "Untitled document"}</span>
                    <span className="cb-recent-time">{relativeTime(workspace.updatedAt, now)}</span>
                    <ArrowUpRight className="cb-recent-arrow" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
