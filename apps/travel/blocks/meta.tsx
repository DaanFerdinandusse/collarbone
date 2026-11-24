// Shared render parts of the travel blocks. Not a block: it registers nothing.

import { ChevronDown } from "lucide-react"
import type { ReactNode } from "react"

export interface Fact {
  field: string
  text: ReactNode
}

const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || value === false || value === "" || (Array.isArray(value) && value.length === 0)

export function facts(entries: ReadonlyArray<readonly [field: string, text: ReactNode]>): Fact[] {
  return entries.filter(([, text]) => !isBlank(text)).map(([field, text]) => ({ field, text }))
}

/**
 * A line of short facts ("Thu 14 May · Sintra · 2 h"). Each fact is its own seat with data-field, so the
 * block contract can tell which field it belongs to (docs/adding-a-block.md section 6); the separator sits
 * inside the seat it precedes.
 */
export function MetaLine({ items, className, ...rest }: { items: readonly Fact[]; className: string; "data-assemble"?: string }) {
  if (items.length === 0) return null
  return (
    <p className={className} {...rest}>
      {items.map((item, index) => (
        <span key={item.field} data-field={item.field}>
          {index > 0 ? <span aria-hidden> · </span> : null}
          {item.text}
        </span>
      ))}
    </p>
  )
}

/**
 * Edit mode: marks the seat of an empty optional field. The editor shows it only while the person works in
 * the block (docs/adding-a-block.md section 7), so an unfilled card reads like the finished document.
 */
export function editOnly(value: unknown): { "data-edit-only"?: "" } {
  return isBlank(value) ? { "data-edit-only": "" } : {}
}

/** Edit mode: a control laid over a photo, shown on hover or focus. */
export const overlay = { "data-edit-overlay": "" } as const

/**
 * Edit mode: a date that reads like the document ("Saturday 16 May 2027") and opens the browser's date picker
 * when clicked. The native field is laid over the text and shows only while it has focus.
 */
export function DateField({
  value,
  label,
  format,
  onChange,
}: {
  value: string | undefined
  label: string
  format(iso: string): string
  onChange(value: string | undefined): void
}) {
  return (
    <span className="relative inline-block" {...editOnly(value)}>
      <span aria-hidden className={value ? undefined : "text-(--color-faint)"}>
        {value ? format(value) : label}
      </span>
      <input
        aria-label={label}
        type="date"
        defaultValue={value}
        onClick={(event) => event.currentTarget.showPicker?.()}
        onChange={(event) => onChange(event.currentTarget.value || undefined)}
        className="absolute inset-0 size-full cursor-pointer border-0 bg-(--color-card) p-0 text-inherit opacity-0 [font:inherit] focus:opacity-100"
      />
    </span>
  )
}

/**
 * Edit mode: a choice that reads like the document's own label (in its case and spacing), with the
 * browser's select laid invisibly over it.
 */
export function ChoiceField<T extends string>({
  value,
  label,
  options,
  onChange,
}: {
  value: T
  label: string
  options: readonly { value: T; text: string }[]
  onChange(value: T): void
}) {
  return (
    <span className="relative inline-flex items-center gap-1">
      <span aria-hidden>{options.find((option) => option.value === value)?.text ?? value}</span>
      <ChevronDown aria-hidden className="size-3 shrink-0 opacity-60" strokeWidth={2} />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as T)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </span>
  )
}
