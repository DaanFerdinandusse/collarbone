"use client"

// The inline text field behind `edit.text(field)`: a plain-text contentEditable span inside a custom
// block. It is uncontrolled while focused, so a save or a re-render never moves the caret or eats a
// keystroke (promise 4); its text follows the stored value only while the person is not in it. Keys,
// paste and drops stay inside the field instead of reaching the editor (where Backspace would delete
// the block).

import { useEffect, useLayoutEffect, useRef } from "react"

export interface FieldTextProps {
  value: string
  placeholder?: string
  multiline?: boolean
  onChange(value: string): void
}

function readText(el: HTMLElement, multiline: boolean): string {
  const text = multiline ? el.innerText : (el.textContent ?? "")
  // An emptied contentEditable can keep a lone line break.
  return text === "\n" ? "" : multiline ? text : text.replace(/\n/g, " ")
}

export function FieldText({ value, placeholder, multiline = false, onChange }: FieldTextProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const onChangeRef = useRef(onChange)
  useLayoutEffect(() => {
    onChangeRef.current = onChange
  })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || el === el.ownerDocument.activeElement) return
    if (readText(el, multiline) !== value) el.textContent = value
    el.toggleAttribute("data-empty", value === "")
  }, [multiline, value])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const stop = (event: Event) => event.stopPropagation()
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation()
      if (event.isComposing) return
      if (event.key === "Escape" || (event.key === "Enter" && !multiline)) {
        event.preventDefault()
        el.blur()
      }
    }
    const onInput = () => {
      const text = readText(el, multiline)
      el.toggleAttribute("data-empty", text === "")
      onChangeRef.current(text)
    }
    const onPaste = (event: ClipboardEvent) => {
      event.stopPropagation()
      event.preventDefault()
      const pasted = event.clipboardData?.getData("text/plain") ?? ""
      // execCommand keeps the browser's own undo stack and fires `input`.
      el.ownerDocument.execCommand("insertText", false, multiline ? pasted : pasted.replace(/\s*\n\s*/g, " "))
    }
    const onDrop = (event: DragEvent) => {
      event.preventDefault()
      event.stopPropagation()
    }
    el.addEventListener("keydown", onKeyDown)
    el.addEventListener("keypress", stop)
    el.addEventListener("keyup", stop)
    el.addEventListener("beforeinput", stop)
    el.addEventListener("input", onInput)
    el.addEventListener("paste", onPaste)
    el.addEventListener("cut", stop)
    el.addEventListener("copy", stop)
    el.addEventListener("drop", onDrop)
    return () => {
      el.removeEventListener("keydown", onKeyDown)
      el.removeEventListener("keypress", stop)
      el.removeEventListener("keyup", stop)
      el.removeEventListener("beforeinput", stop)
      el.removeEventListener("input", onInput)
      el.removeEventListener("paste", onPaste)
      el.removeEventListener("cut", stop)
      el.removeEventListener("copy", stop)
      el.removeEventListener("drop", onDrop)
    }
  }, [multiline])

  return (
    <span
      ref={ref}
      className="cb-field"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={placeholder}
      aria-multiline={multiline || undefined}
      data-placeholder={placeholder}
      data-multiline={multiline ? "" : undefined}
      spellCheck
    />
  )
}
