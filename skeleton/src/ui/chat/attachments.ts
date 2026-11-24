"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** Uploads one file for a chat and returns its id (contract: app/api/files/route.ts). */
export type UploadFile = (file: File, chatId: string) => Promise<{ fileId: string }>

/** The same limit the files table enforces. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const ATTACHMENT_ACCEPT = "image/*,application/pdf"

export interface StagedFile {
  key: string
  name: string
  mediaType: string
  /** A local preview for images. */
  previewUrl: string | null
  status: "uploading" | "ready" | "failed"
  fileId: string | null
}

export function isAcceptedFile(file: { type: string }): boolean {
  return file.type.startsWith("image/") || file.type === "application/pdf"
}

/** Posts the file as multipart form data ({ file, chatId }) and reads `fileId` (or `id`) from the reply. */
export const postFile: UploadFile = async (file, chatId) => {
  const body = new FormData()
  body.append("file", file)
  body.append("chatId", chatId)
  const response = await fetch("/api/files", { method: "POST", body })
  if (!response.ok) throw new Error(`Upload failed (${response.status})`)
  const reply = (await response.json()) as { fileId?: unknown; id?: unknown }
  const fileId = typeof reply.fileId === "string" ? reply.fileId : typeof reply.id === "string" ? reply.id : null
  if (!fileId) throw new Error("Upload reply has no file id")
  return { fileId }
}

let counter = 0

/** Files staged in the composer: uploaded as soon as they are added, sent as ids with the message. */
export function useAttachments(upload: UploadFile, chatId: string) {
  const [staged, setStaged] = useState<StagedFile[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const previews = useRef(new Set<string>())

  const patch = useCallback((key: string, change: Partial<StagedFile>) => {
    setStaged((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)))
  }, [])

  const add = useCallback(
    (files: readonly File[]) => {
      const accepted = files.filter((file) => isAcceptedFile(file) && file.size <= MAX_ATTACHMENT_BYTES)
      const skipped = files.length - accepted.length
      setNotice(skipped ? `${skipped === 1 ? "One file was" : `${skipped} files were`} left out: images or PDFs up to 10 MB.` : null)
      const items = accepted.map((file): StagedFile => {
        const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null
        if (previewUrl) previews.current.add(previewUrl)
        counter += 1
        return { key: `att-${counter}`, name: file.name, mediaType: file.type, previewUrl, status: "uploading", fileId: null }
      })
      setStaged((list) => [...list, ...items])
      items.forEach((item, i) => {
        upload(accepted[i], chatId).then(
          ({ fileId }) => patch(item.key, { status: "ready", fileId }),
          () => patch(item.key, { status: "failed" }),
        )
      })
    },
    [chatId, patch, upload],
  )

  const remove = useCallback((key: string) => {
    setStaged((list) => {
      const item = list.find((entry) => entry.key === key)
      if (item?.previewUrl) {
        URL.revokeObjectURL(item.previewUrl)
        previews.current.delete(item.previewUrl)
      }
      return list.filter((entry) => entry.key !== key)
    })
  }, [])

  /** Empties the composer after a send; a failed send puts the list back with `restore`. */
  const clear = useCallback(() => {
    setStaged([])
    setNotice(null)
  }, [])

  useEffect(() => {
    const urls = previews.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const busy = staged.some((item) => item.status === "uploading")
  const fileIds = staged.flatMap((item) => (item.status === "ready" && item.fileId ? [item.fileId] : []))
  return { staged, notice, busy, fileIds, add, remove, clear, restore: setStaged }
}

export type Attachments = ReturnType<typeof useAttachments>
