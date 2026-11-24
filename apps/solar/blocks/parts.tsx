// Edit-mode controls shared by the solar blocks. Not a block: it registers nothing. Render calls no hooks, so
// every control is uncontrolled (defaultValue plus onChange).

const control =
  "min-w-0 rounded-[4px] border-0 bg-transparent p-0 text-inherit [font:inherit] [letter-spacing:inherit] focus:bg-(--color-card)"

export function NumberInput({
  value,
  label,
  onValue,
  integer = true,
  className = "",
}: {
  value: number | undefined
  label: string
  onValue(value: number | undefined): void
  integer?: boolean
  className?: string
}) {
  return (
    <input
      aria-label={label}
      type="number"
      step={integer ? 1 : "any"}
      defaultValue={value}
      onChange={(event) => {
        const text = event.currentTarget.value
        if (text === "") return onValue(undefined)
        const parsed = Number(text)
        if (Number.isFinite(parsed)) onValue(integer ? Math.round(parsed) : parsed)
      }}
      className={`${control} w-[6ch] ${className}`}
    />
  )
}

export function TextInput({
  value,
  label,
  onValue,
  className = "",
}: {
  value: string | undefined
  label: string
  onValue(value: string): void
  className?: string
}) {
  return (
    <input
      aria-label={label}
      defaultValue={value}
      onChange={(event) => onValue(event.currentTarget.value)}
      className={`${control} w-full ${className}`}
    />
  )
}

export function SelectInput<T extends string>({
  value,
  label,
  options,
  format,
  onValue,
}: {
  value: T
  label: string
  options: readonly T[]
  format(value: T): string
  onValue(value: T): void
}) {
  return (
    <select
      aria-label={label}
      defaultValue={value}
      onChange={(event) => onValue(event.currentTarget.value as T)}
      className={`${control} cursor-pointer`}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {format(option)}
        </option>
      ))}
    </select>
  )
}
