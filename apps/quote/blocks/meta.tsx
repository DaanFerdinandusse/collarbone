// Shared render parts of the quote blocks. Not a block: it registers nothing.

const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || value === false || value === "" || (Array.isArray(value) && value.length === 0)

/**
 * Edit mode: marks the seat of an empty optional field. The editor shows it only while the person works in
 * the block (docs/adding-a-block.md section 7), so an unfilled block reads like the finished document.
 */
export function editOnly(value: unknown): { "data-edit-only"?: "" } {
  return isBlank(value) ? { "data-edit-only": "" } : {}
}

/** Edit mode: a control laid over content, shown on hover or focus. */
export const overlay = { "data-edit-overlay": "" } as const

/**
 * Edit mode: a date that reads like the document ("12 March 2026") and opens the browser's date picker when
 * clicked. The native field is laid over the text and shows only while it has focus.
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
