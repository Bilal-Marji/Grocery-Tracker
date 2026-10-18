import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { useId } from 'react'

type Variant = 'primary' | 'secondary' | 'plain' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand text-white active:bg-brand-strong disabled:bg-stone-300 dark:disabled:bg-stone-700',
  secondary:
    'bg-white text-brand ring-1 ring-stone-200 active:bg-stone-50 dark:bg-stone-900 dark:text-green-400 dark:ring-stone-700',
  plain: 'text-brand active:opacity-60 dark:text-green-400',
  danger: 'text-red-600 active:opacity-60 dark:text-red-400',
}

export function Button({
  variant = 'primary',
  busy = false,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  const sized = variant === 'plain' || variant === 'danger' ? 'min-h-11 px-2' : 'min-h-12 w-full rounded-xl px-4'
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy}
      className={`${sized} font-semibold transition-colors select-none disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
    >
      {busy ? 'Please wait…' : children}
    </button>
  )
}

const FIELD = 'w-full bg-transparent py-1 outline-none placeholder:text-stone-400'

/** A labelled input row, meant to sit inside a <Section>. */
export function TextField({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className="flex min-h-12 items-center gap-3 border-b border-stone-100 px-4 py-2 last:border-b-0 dark:border-stone-800"
    >
      <span className="w-28 shrink-0 text-stone-600 dark:text-stone-300">{label}</span>
      <input id={id} className={FIELD} {...rest} />
    </label>
  )
}

export function SelectField({
  label,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className="flex min-h-12 items-center gap-3 border-b border-stone-100 px-4 py-2 last:border-b-0 dark:border-stone-800"
    >
      <span className="w-28 shrink-0 text-stone-600 dark:text-stone-300">{label}</span>
      <select id={id} className={`${FIELD} appearance-none`} {...rest}>
        {children}
      </select>
    </label>
  )
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {message}
    </p>
  )
}

export function CenteredMessage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center p-8 text-center text-stone-500">{children}</div>
}
