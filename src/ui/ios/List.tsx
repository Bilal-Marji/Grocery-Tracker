import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { ChevronRight, ChevronsUpDown, Minus, Plus } from 'lucide-react'
import { playSound } from '../../lib/sound'

/** Inset grouped section, as in Settings: optional header above, footer below. */
export function InsetGroup({ header, footer, children }: { header?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      {header && <h2 className="mb-1.5 px-4 text-footnote text-label-2">{header}</h2>}
      <div className="overflow-hidden rounded-group bg-surface">{children}</div>
      {footer && <p className="mt-1.5 px-4 text-footnote text-label-2">{footer}</p>}
    </section>
  )
}

/**
 * One row. Separators are inset to the text column like UIKit (they start after a leading icon).
 * Pass `onClick` to make it a tappable row with press highlight; `chevron` adds a disclosure arrow.
 */
export function Cell({
  leading,
  title,
  subtitle,
  detail,
  trailing,
  chevron,
  onClick,
  tone = 'default',
  nested = false,
  wrapTitle = false,
  wrapTrailing = false,
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  detail?: ReactNode
  trailing?: ReactNode
  chevron?: boolean
  onClick?: () => void
  tone?: 'default' | 'tint' | 'destructive'
  /** Rendered inside a wrapper (e.g. SwipeRow) that is itself the group's row. */
  nested?: boolean
  /** Let a long title run onto more lines instead of cutting it off (narrow phone, big text). */
  wrapTitle?: boolean
  /** When the title would get squeezed narrower than 7em (about a dozen characters), move `trailing` to its own line. */
  wrapTrailing?: boolean
}) {
  const root = nested ? '' : 'group/cell'
  const titleColor = tone === 'tint' ? 'text-tint' : tone === 'destructive' ? 'text-red-text' : 'text-label'
  const body = (
    <>
      {leading && <span className="flex shrink-0 items-center py-2 pl-4">{leading}</span>}
      <span
        className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 border-b border-separator py-2.5 pr-4 group-last/cell:border-b-0 ${leading ? 'ml-3' : 'ml-4'} ${wrapTrailing ? 'flex-wrap gap-y-2' : ''}`}
      >
        <span className={`flex flex-1 flex-col text-left ${wrapTrailing ? 'min-w-[7em]' : 'min-w-0'}`}>
          <span className={`${wrapTitle ? 'break-words' : 'truncate'} ${titleColor}`}>{title}</span>
          {subtitle && <span className="truncate text-subhead text-label-2">{subtitle}</span>}
        </span>
        {detail !== undefined && <span className="shrink-0 text-label-2 tabular">{detail}</span>}
        {trailing}
        {chevron && <ChevronRight aria-hidden size={18} strokeWidth={2.4} className="-mr-1 shrink-0 text-label-3" />}
      </span>
    </>
  )
  if (onClick) {
    return (
      <button
        type="button"
        onPointerDown={() => playSound('tap')}
        onClick={onClick}
        className={`${root} flex w-full items-stretch transition-colors duration-200 active:bg-surface-pressed active:duration-0`}
      >
        {body}
      </button>
    )
  }
  return <div className={`${root} flex w-full items-stretch`}>{body}</div>
}

/** A text field row: label on the left, input filling the rest (Settings / Contacts style). */
export function TextFieldCell({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId()
  return (
    <div className="group/cell flex w-full items-stretch">
      <label htmlFor={id} className="ml-4 flex min-h-11 flex-1 items-center gap-3 border-b border-separator pr-4 group-last/cell:border-b-0">
        <span className="w-28 shrink-0">{label}</span>
        <input id={id} className="min-w-0 flex-1 bg-transparent py-2.5 text-label outline-none placeholder:text-label-3" {...rest} />
      </label>
    </div>
  )
}

/**
 * UISwitch row. Safari 17.4+ renders `<input type="checkbox" switch>` as the native iOS switch
 * (with its haptic tick on iPhone); other browsers fall back to a tinted checkbox.
 */
export function SwitchCell({
  label,
  subtitle,
  checked,
  disabled,
  onChange,
}: {
  label: string
  subtitle?: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  const id = useId()
  return (
    <div className="group/cell flex w-full items-stretch">
      <label htmlFor={id} className="ml-4 flex min-h-11 flex-1 items-center gap-3 border-b border-separator py-2 pr-4 group-last/cell:border-b-0">
        <span className="flex min-w-0 flex-1 flex-col">
          <span>{label}</span>
          {subtitle && <span className="text-subhead text-label-2">{subtitle}</span>}
        </span>
        <input
          id={id}
          type="checkbox"
          {...{ switch: '' }}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          // No size override: Safari draws the full-size native iOS switch (51 × 31 pt).
          className="shrink-0 accent-[var(--ios-tint-button)]"
        />
      </label>
    </div>
  )
}

/** UIStepper row. */
export function StepperCell({
  label,
  value,
  min,
  max,
  onChange,
  format = (n) => String(n),
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (next: number) => void
  format?: (n: number) => string
}) {
  const step = 'press hit-44 flex h-8 w-[47px] items-center justify-center rounded-lg focus-visible:outline-offset-[-2px] disabled:text-label-3'
  const change = (next: number) => {
    playSound('tick')
    onChange(next)
  }
  return (
    <Cell
      title={label}
      wrapTitle
      detail={<span aria-live="polite">{format(value)}</span>}
      trailing={
        <span className="flex rounded-lg bg-fill">
          <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} className={step} disabled={value <= min} onClick={() => change(value - 1)}>
            <Minus size={18} strokeWidth={2.4} />
          </button>
          <span aria-hidden className="my-1.5 w-px bg-separator" />
          <button type="button" aria-label={`More ${label.toLowerCase()}`} className={step} disabled={value >= max} onClick={() => change(value + 1)}>
            <Plus size={18} strokeWidth={2.4} />
          </button>
        </span>
      }
    />
  )
}

/**
 * Pop-up button row: shows the chosen value with up/down chevrons and opens the native iOS picker.
 * The real <select> covers the row, so VoiceOver and the system picker both work.
 */
export function PickerCell<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (next: T) => void
}) {
  const id = useId()
  const current = options.find((o) => o.value === value)?.label ?? ''
  return (
    <div className="group/cell relative flex w-full items-stretch active:bg-surface-pressed">
      <span className="ml-4 flex min-h-11 flex-1 items-center gap-3 border-b border-separator pr-4 group-last/cell:border-b-0">
        <label htmlFor={id} className="flex-1">
          {label}
        </label>
        <span className="flex items-center gap-1 text-label-2">
          {current}
          <ChevronsUpDown aria-hidden size={15} strokeWidth={2.4} />
        </span>
      </span>
      <select
        id={id}
        value={String(value)}
        onChange={(e) => {
          const picked = options.find((o) => String(o.value) === e.target.value)
          if (picked) {
            playSound('select')
            onChange(picked.value)
          }
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}
