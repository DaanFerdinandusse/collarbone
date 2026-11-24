"use client"

import { ChevronLeft, ExternalLink, PanelRightClose, PanelRightOpen } from "lucide-react"
import { useEffect, type CSSProperties, type ReactNode } from "react"
import type { SaveState } from "../../client/types"
import { DOCK_RAIL_WIDTH } from "./dock-size"
import { SaveStatus, ViewSwitch, type DocView } from "./dock-parts"
import type { useDockWidth } from "./use-dock"

interface DockHeaderProps {
  title: string
  saveState: SaveState
  view: DocView
  onView(view: DocView): void
  readHref: string
  /** The leading control: collapse in the docked layout, back to the chat in the overlay. */
  leading: ReactNode
}

function DockHeader({ title, saveState, view, onView, readHref, leading }: DockHeaderProps) {
  return (
    <header className="cb-bar cb-dock-bar">
      {leading}
      <div className="cb-dock-heading">
        <h2 className="cb-dock-title">{title}</h2>
        <SaveStatus state={saveState} />
      </div>
      <ViewSwitch view={view} onChange={onView} />
      <a className="cb-icon-button" href={readHref} target="_blank" rel="noreferrer" aria-label="Open the read page" title="Open the read page">
        <ExternalLink aria-hidden />
      </a>
    </header>
  )
}

interface ArtifactDockProps {
  title: string
  saveState: SaveState
  view: DocView
  onView(view: DocView): void
  readHref: string
  /** The agent is writing into the document: the collapsed rail shows it. */
  writing: boolean
  children: ReactNode
}

interface DockedProps extends ArtifactDockProps {
  collapsed: boolean
  onCollapsedChange(collapsed: boolean): void
  size: ReturnType<typeof useDockWidth>
}

/**
 * The docked layout (1024px and up). The panel is pinned to the right edge at its open width, so
 * when the dock collapses its clip edge sweeps over still content instead of reflowing it.
 */
export function DockedArtifact({ collapsed, onCollapsedChange, size, writing, children, ...header }: DockedProps) {
  const open = !collapsed
  const style = {
    "--dock-width": size.width === null ? undefined : `${size.width}px`,
    "--dock-rail": `${DOCK_RAIL_WIDTH}px`,
  } as CSSProperties
  return (
    <aside
      className="cb-dock"
      data-collapsed={collapsed ? "" : undefined}
      data-dragging={size.dragging ? "" : undefined}
      aria-label="Document"
      style={style}
    >
      {open && (
        <div
          className="cb-dock-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the chat and the document"
          aria-valuemin={20}
          aria-valuemax={80}
          aria-valuenow={size.chatShare}
          tabIndex={0}
          {...size.handle}
        />
      )}
      <div className="cb-dock-panel" inert={collapsed}>
        <DockHeader
          {...header}
          leading={
            <button
              type="button"
              className="cb-icon-button"
              aria-label="Collapse the document"
              title="Collapse the document"
              onClick={() => onCollapsedChange(true)}
            >
              <PanelRightClose aria-hidden />
            </button>
          }
        />
        <div className="cb-dock-body">{children}</div>
      </div>
      <div className="cb-dock-rail" inert={open}>
        <button
          type="button"
          className="cb-icon-button"
          aria-label="Open the document"
          title="Open the document"
          onClick={() => onCollapsedChange(false)}
        >
          <PanelRightOpen aria-hidden />
        </button>
        {writing && <span className="cb-rail-writing" aria-label="The agent is writing" role="status" />}
        <span className="cb-rail-title" aria-hidden>
          {header.title}
        </span>
      </div>
    </aside>
  )
}

interface OverlayProps extends ArtifactDockProps {
  closing: boolean
  onClose(): void
}

/** Below 1024px the dock is a full-screen sheet over the chat, with a way back. Escape closes it. */
export function OverlayArtifact({ closing, onClose, writing, children, ...header }: OverlayProps) {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <aside
      className="cb-overlay"
      data-closing={closing ? "" : undefined}
      data-writing={writing ? "" : undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Document"
    >
      <DockHeader
        {...header}
        leading={
          <button type="button" className="cb-back" onClick={onClose} autoFocus>
            <ChevronLeft aria-hidden />
            Chat
          </button>
        }
      />
      <div className="cb-dock-body">{children}</div>
    </aside>
  )
}
