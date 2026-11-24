"use client"

// The BlockNote editor bound to a document session (docs/architecture.md sections 6 and 7). It is
// loaded in the browser only; <DocumentEditor /> shows the read render until it is ready.
//
//   person -> session   every change the person makes is read back as blocks and handed to
//                       session.editLocal (the session diffs, debounces and saves);
//   session -> editor   every new session document is applied as one programmatic transaction
//                       (applyToEditor), never touching a dirty block, keeping the caret and the view;
//   agent work          ghosts are widgets at their anchor (never document nodes), locked blocks reject
//                       the person's input and wear the ring and chip, arrivals settle in place, and
//                       the view follows the block being written until the person scrolls away.

import { filterSuggestionItems } from "@blocknote/core"
import { BlockNoteView, type Theme } from "@blocknote/mantine"
import { FormattingToolbarController, SideMenuController, SuggestionMenuController, useCreateBlockNote } from "@blocknote/react"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from "react"
import { createPortal } from "react-dom"

import type { Ghost } from "../client/types"
import type { BlockId } from "../doc/types"
import { JumpPill } from "../ui/work/work"
import { applyToEditor, editorContent, setWork, type EditorWriter } from "./apply"
import { EditorDocContext, EditorWorkContext } from "./custom-block"
import type { DocumentEditorProps } from "./document-editor"
import { editorOptions } from "./editor-options"
import { GhostGroup } from "./ghost-view"
import { CollarboneSideMenu, CollarboneToolbar, slashMenuItems } from "./menus"
import type { CollarboneEditor } from "./schema"
import { bringIntoView, captureAnchor, inView, restoreAnchor, scrollParent } from "./viewport"
import type { GhostSlot, WorkState } from "./work-plugin"

/** How long an arriving block wears the settle animation (the veil and the assembly). */
const SETTLE_MS = 900

interface GhostGroupInfo {
  key: string
  anchor: BlockId | null
  ghosts: Ghost[]
}

function groupGhosts(ghosts: readonly Ghost[]): GhostGroupInfo[] {
  const groups = new Map<string, GhostGroupInfo>()
  for (const ghost of ghosts) {
    const group = groups.get(ghost.toolCallId)
    if (group) group.ghosts.push(ghost)
    else groups.set(ghost.toolCallId, { key: ghost.toolCallId, anchor: ghost.after, ghosts: [ghost] })
  }
  return [...groups.values()]
}

const keyOf = (ids: Iterable<string>) => [...ids].sort().join(",")

/** BlockNote's menus in the shell's palette; the editor surface itself is the document (editor.css). */
const THEME: Theme = {
  colors: {
    editor: { text: "var(--doc-body)", background: "transparent" },
    menu: { text: "var(--color-foreground)", background: "var(--color-card)" },
    tooltip: { text: "var(--color-primary-foreground)", background: "var(--color-primary)" },
    hovered: { text: "var(--color-foreground)", background: "var(--color-muted)" },
    selected: { text: "var(--color-primary-foreground)", background: "var(--color-primary)" },
    disabled: { text: "var(--color-faint)", background: "var(--color-muted)" },
    shadow: "oklch(0.24 0.012 55 / 0.14)",
    border: "var(--color-border)",
    sideMenu: "var(--color-faint)",
  },
  borderRadius: 7,
  fontFamily: "var(--font-sans)",
}

const NAVIGATION_KEYS = new Set(["PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End", " "])

export default function BlockNoteDocumentEditor({ session, registry, view }: DocumentEditorProps) {
  const [initialBlocks] = useState(() => session.doc.blocks)
  const editor = useCreateBlockNote(editorOptions(registry, initialBlocks), []) as unknown as CollarboneEditor
  const writer = editor as unknown as EditorWriter
  const root = useRef<HTMLDivElement>(null)
  const programmatic = useRef(false)
  const sessionRef = useRef(session)
  useLayoutEffect(() => {
    sessionRef.current = session
  })

  // The person's changes. BlockNote reports a change synchronously inside the transaction, so the
  // flag set around programmatic writes tells the two apart.
  useEffect(
    () =>
      editor.onChange(() => {
        if (programmatic.current) return
        const current = sessionRef.current
        current.editLocal(editorContent(writer, current.doc.blocks))
      }),
    [editor, writer],
  )

  // Ghost widgets: each tool call's ghosts render into one host element that the editor places.
  // A cache of DOM nodes, not React state: created on first use, dropped when their tool call ends.
  const [hosts] = useState(() => new Map<string, HTMLElement>())
  const hostFor = useCallback(
    (key: string) => {
      let host = hosts.get(key)
      if (!host) {
        host = document.createElement("div")
        host.className = "cb-editor-ghosts"
        hosts.set(key, host)
      }
      return host
    },
    [hosts],
  )
  const groups = useMemo(() => groupGhosts(session.ghosts), [session.ghosts])
  const slotsKey = groups.map((group) => `${group.key}@${group.anchor ?? ""}`).join("|")
  const lockedKey = keyOf(session.lockedIds)
  // Blocks wearing the settle animation; the plugin draws it, so this never re-renders the component.
  const settling = useRef(new Set<BlockId>())
  const applied = useRef({ slots: "", locked: "" })
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  // Session -> editor, before paint: the ghost that leaves and the block that arrives swap in one frame.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const work: Partial<WorkState> = {}
    if (slotsKey !== applied.current.slots) {
      work.ghosts = groups.map((group): GhostSlot => ({ key: group.key, anchor: group.anchor, host: hostFor(group.key) }))
    }
    if (lockedKey !== applied.current.locked) work.locked = new Set(session.lockedIds)
    applied.current = { slots: slotsKey, locked: lockedKey }

    const container = scrollParent(el)
    const anchor = captureAnchor(el, container)
    programmatic.current = true
    let touched: BlockId[]
    try {
      touched = applyToEditor(writer, session.doc.blocks, session.dirtyIds, registry, Object.keys(work).length > 0 ? work : undefined)
    } finally {
      programmatic.current = false
    }
    for (const key of hosts.keys()) if (!groups.some((group) => group.key === key)) hosts.delete(key)
    if (touched.length === 0) return
    restoreAnchor(anchor, container)
    requestAnimationFrame(() => restoreAnchor(anchor, container))

    const byAgent = touched.filter((id) => session.doc.blocks.find((block) => block.id === id)?.by === "agent")
    if (byAgent.length > 0) {
      const update = (ids: BlockId[], add: boolean) => {
        for (const id of ids) {
          if (add) settling.current.add(id)
          else settling.current.delete(id)
        }
        programmatic.current = true
        try {
          setWork(writer, { settling: new Set(settling.current) })
        } finally {
          programmatic.current = false
        }
      }
      update(byAgent, true)
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        update(byAgent, false)
      }, SETTLE_MS)
      timers.current.add(timer)
    }
  }, [groups, hostFor, hosts, lockedKey, registry, session.dirtyIds, session.doc.blocks, session.lockedIds, slotsKey, writer])

  // Follow: keep the block being written in view until the person scrolls away; then offer the pill.
  const [away, setAway] = useState(false)
  const working = groups.length > 0 || session.lockedIds.size > 0
  const target = useCallback((): Element | null => {
    const el = root.current
    if (!el) return null
    const lastGroup = groups.at(-1)
    if (lastGroup) return hosts.get(lastGroup.key)?.lastElementChild ?? null
    const locked = [...session.lockedIds].at(-1)
    return locked ? el.querySelector(`.bn-block-outer[data-id="${CSS.escape(locked)}"]`) : null
  }, [groups, hosts, session.lockedIds])

  useEffect(() => {
    const el = root.current
    if (!el || !working) return
    const container = scrollParent(el)
    let frame = 0
    const judge = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const now = target()
        if (now) setAway(!inView(now, container))
      })
    }
    // The person working in the document (a click into it, typing) holds the camera where they are:
    // following the agent then would scroll their caret away. The pill brings them back.
    const holdsCamera = (target: EventTarget | null) =>
      target instanceof Node && el.contains(target) && !(target instanceof Element && target.closest(".cb-jump-seat"))
    const onKey = (event: KeyboardEvent) => {
      if (NAVIGATION_KEYS.has(event.key)) judge()
      else if (holdsCamera(event.target)) setAway(true)
    }
    const onPointer = (event: PointerEvent) => {
      if (holdsCamera(event.target)) setAway(true)
    }
    container.addEventListener("wheel", judge, { passive: true })
    container.addEventListener("touchmove", judge, { passive: true })
    container.addEventListener("keydown", onKey)
    container.addEventListener("pointerdown", onPointer)
    return () => {
      cancelAnimationFrame(frame)
      container.removeEventListener("wheel", judge)
      container.removeEventListener("touchmove", judge)
      container.removeEventListener("keydown", onKey)
      container.removeEventListener("pointerdown", onPointer)
    }
  }, [target, view, working])

  const ghostsKey = session.ghosts.map((ghost) => `${ghost.id}:${JSON.stringify(ghost.data).length}`).join("|")
  useEffect(() => {
    const el = root.current
    if (!el || !working || away) return
    const frame = requestAnimationFrame(() => {
      const now = target()
      if (now) bringIntoView(now, scrollParent(el))
    })
    return () => cancelAnimationFrame(frame)
  }, [away, ghostsKey, lockedKey, target, working])

  const [wasWorking, setWasWorking] = useState(working)
  if (working !== wasWorking) {
    setWasWorking(working)
    if (!working) setAway(false)
  }

  const jump = useCallback(() => {
    const el = root.current
    const now = target()
    setAway(false)
    if (el && now) bringIntoView(now, scrollParent(el))
  }, [target])

  const onBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (!root.current?.contains(event.relatedTarget as Node | null)) void sessionRef.current.flush()
  }, [])

  const workValue = useMemo(() => ({ lockedIds: session.lockedIds }), [session.lockedIds])
  const getItems = useCallback(async (query: string) => filterSuggestionItems(slashMenuItems(editor, registry), query), [editor, registry])

  return (
    <div ref={root} className="cb-doc cb-editor" data-view={view} data-working={working ? "" : undefined} onBlur={onBlur}>
      <EditorWorkContext.Provider value={workValue}>
        <EditorDocContext.Provider value={session.doc}>
        <BlockNoteView
          editor={editor}
          theme={THEME}
          sideMenu={false}
          slashMenu={false}
          formattingToolbar={false}
          emojiPicker={false}
          filePanel={false}
          tableHandles={false}
          comments={false}
        >
          <SideMenuController sideMenu={CollarboneSideMenu} />
          <SuggestionMenuController triggerCharacter="/" getItems={getItems} />
          <FormattingToolbarController formattingToolbar={CollarboneToolbar} />
        </BlockNoteView>
        </EditorDocContext.Provider>
      </EditorWorkContext.Provider>
      {groups.map((group) => createPortal(<GhostGroup ghosts={group.ghosts} registry={registry} doc={session.doc} />, hostFor(group.key), group.key))}
      <div className="cb-editor-pill" aria-hidden={!(away && working)}>
        <JumpPill visible={away && working} onJump={jump} />
      </div>
    </div>
  )
}
