import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, CircleAlert, CircleCheck, CircleHelp, CircleMinus, type LucideIcon } from 'lucide-react'
import { playSound } from '../../lib/sound'
import type { StockStatus } from '../../domain/stock'

/** Reminders-style completion circle, drawn only (for rows that are themselves the tap target). */
export function CheckMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-[26px] shrink-0 items-center justify-center rounded-full border-2 transition-[background-color,border-color,transform] duration-300 ease-[var(--ease-spring)] reduce-motion:scale-100 ${
        checked ? 'scale-100 border-tint-button bg-tint-button text-white' : 'scale-95 border-label-3 bg-transparent text-transparent'
      }`}
    >
      <Check size={16} strokeWidth={3.2} />
    </span>
  )
}

/** Reminders-style completion circle as its own control. Fills green with a springy pop and a tick. */
export function CheckCircle({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onPointerDown={() => playSound(checked ? 'tap' : 'tick')}
      onClick={() => onChange(!checked)}
      className="press -m-2 flex size-11 shrink-0 items-center justify-center"
    >
      <CheckMark checked={checked} />
    </button>
  )
}

const STATUS: Record<StockStatus, { icon: LucideIcon; text: string; className: string }> = {
  out: { icon: CircleMinus, text: 'All gone', className: 'text-red-text' },
  low: { icon: CircleAlert, text: 'Running low', className: 'text-orange-text' },
  ok: { icon: CircleCheck, text: 'Stocked', className: 'text-tint' },
  unknown: { icon: CircleHelp, text: 'Not sure', className: 'text-label-2' },
}

/** Status glyph + word: colour is never the only signal. */
export function StatusIcon({ status, size = 22 }: { status: StockStatus; size?: number }) {
  const s = STATUS[status]
  return <s.icon aria-label={s.text} size={size} strokeWidth={2.2} className={`shrink-0 ${s.className}`} />
}

export function statusText(status: StockStatus): string {
  return STATUS[status].text
}

export function statusClass(status: StockStatus): string {
  return STATUS[status].className
}

/** UISegmentedControl. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-[9px] bg-fill p-0.5">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onPointerDown={() => playSound('select')}
            onClick={() => onChange(o.value)}
            className={`hit-44 min-h-8 flex-1 rounded-[7px] px-2 text-footnote font-semibold transition-[background-color,box-shadow] duration-200 ${
              on ? 'bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-[#636366]' : ''
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Big tinted action tile used in item sheets (two per row). */
export function ActionTile({
  icon: Icon,
  label,
  tone,
  onClick,
  disabled,
}: {
  icon: LucideIcon
  label: string
  tone: 'green' | 'orange' | 'red' | 'gray'
  onClick: () => void
  disabled?: boolean
}) {
  const tones = {
    green: 'text-tint',
    orange: 'text-orange-text',
    red: 'text-red-text',
    gray: 'text-label',
  }
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={() => playSound('tap')}
      onClick={onClick}
      className={`press flex min-h-[76px] flex-col items-start justify-between rounded-group bg-surface p-3.5 text-left disabled:opacity-40 ${tones[tone]}`}
    >
      <Icon aria-hidden size={24} strokeWidth={2.2} />
      <span className="text-headline font-semibold text-label">{label}</span>
    </button>
  )
}

/**
 * Transient banner above the tab bar with an optional Undo, like iOS's "Undo" toasts.
 * Pass a changing `id` to show a new message.
 */
export function Toast({ message, id, action, onAction }: { message: ReactNode; id: number; action?: string; onAction?: () => void }) {
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (!id) return
    setVisible(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), 4000)
    return () => clearTimeout(timer.current)
  }, [id])
  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center px-6 transition-[opacity,transform] duration-300 ease-[var(--ease-spring)] bottom-[calc(max(env(safe-area-inset-bottom),12px)+80px)] ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0 reduce-motion:translate-y-0'
      }`}
    >
      <div className={`${visible ? 'pointer-events-auto' : 'pointer-events-none'} flex min-h-11 w-full max-w-sm items-center gap-3 rounded-full bg-material py-1.5 pr-1.5 pl-5 shadow-card ring-[0.5px] ring-separator backdrop-blur-xl backdrop-saturate-[1.8]`}>
        <span className="flex-1 truncate text-subhead">{message}</span>
        {action && onAction && (
          <button
            type="button"
            onPointerDown={() => playSound('tap')}
            onClick={() => {
              setVisible(false)
              onAction()
            }}
            className="press hit-44 min-h-9 rounded-full bg-tint-soft px-4 text-subhead font-semibold text-tint"
          >
            {action}
          </button>
        )}
      </div>
    </div>
  )
}
