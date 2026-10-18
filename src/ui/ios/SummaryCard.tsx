import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { playSound } from '../../lib/sound'

// Text-safe variants: the raw system orange/blue fail 4.5:1 as text on white.
const ACCENT = {
  green: 'text-tint',
  orange: 'text-orange-text',
  blue: 'text-blue-text',
} as const

/**
 * Health-style summary card: a coloured category label with its glyph, an optional note on the
 * right, then the content. Tappable when `onClick` is set (the whole card is the target).
 */
export function SummaryCard({
  icon: Icon,
  label,
  accent = 'green',
  note,
  onClick,
  children,
}: {
  icon: LucideIcon
  label: string
  accent?: keyof typeof ACCENT
  note?: ReactNode
  onClick?: () => void
  children: ReactNode
}) {
  const header = (
    <div className="flex items-center gap-1.5">
      <Icon aria-hidden size={18} strokeWidth={2.4} className={ACCENT[accent]} />
      <span className={`flex-1 text-subhead font-semibold ${ACCENT[accent]}`}>{label}</span>
      {note && <span className="text-footnote text-label-2">{note}</span>}
      {onClick && <ChevronRight aria-hidden size={16} strokeWidth={2.6} className="text-label-3" />}
    </div>
  )
  const className = 'flex w-full flex-col gap-2 rounded-group bg-surface px-4 py-3.5 text-left'
  if (onClick) {
    return (
      <button
        type="button"
        onPointerDown={() => playSound('tap')}
        onClick={onClick}
        className={`${className} press`}
      >
        {header}
        {children}
      </button>
    )
  }
  return (
    <section className={className}>
      {header}
      {children}
    </section>
  )
}

/** Health-style section heading (Title 3, bold), used above groups of cards. */
export function SectionTitle({ children, trailing }: { children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="-mb-5 flex items-end justify-between px-1">
      <h2 className="text-title3 font-bold">{children}</h2>
      {trailing}
    </div>
  )
}
