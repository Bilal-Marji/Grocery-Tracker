import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { playSound, type SoundKind } from '../../lib/sound'

type Variant = 'filled' | 'tinted' | 'plain' | 'destructive'

const VARIANTS: Record<Variant, string> = {
  filled: 'bg-tint-button text-white disabled:bg-fill disabled:text-label-3',
  tinted: 'bg-tint-soft text-tint disabled:text-label-3',
  plain: 'text-tint disabled:text-label-3',
  destructive: 'text-red-text disabled:text-label-3',
}

/**
 * iOS button. `filled` and `tinted` are capsule "large" buttons (50pt tall); `plain` and
 * `destructive` are bar-style text buttons. Feedback fires on press-down, like UIKit.
 */
export function Button({
  variant = 'filled',
  busy = false,
  busyLabel = 'One sec…',
  icon,
  className = '',
  children,
  disabled,
  type = 'button',
  sound = 'tap',
  onPointerDown,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  busy?: boolean
  busyLabel?: string
  icon?: ReactNode
  /** Click sound on touch-down, or false for none. */
  sound?: SoundKind | false
}) {
  const shape =
    variant === 'filled' || variant === 'tinted'
      ? 'min-h-[50px] w-full rounded-full px-5 text-headline font-semibold'
      : 'min-h-11 px-1 text-body'
  return (
    <button
      type={type}
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onPointerDown={(e) => {
        if (sound) playSound(sound)
        onPointerDown?.(e)
      }}
      className={`press inline-flex items-center justify-center gap-2 select-none disabled:cursor-not-allowed ${shape} ${VARIANTS[variant]} ${className}`}
    >
      {busy ? <Spinner /> : icon}
      <span>{busy ? busyLabel : children}</span>
    </button>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-[1em] animate-spin rounded-full border-2 border-current border-r-transparent opacity-80 ${className}`}
    />
  )
}
