import type { LucideIcon } from 'lucide-react'

export type TileColor = 'green' | 'orange' | 'red' | 'blue' | 'purple' | 'pink' | 'teal' | 'gray'

const BG: Record<TileColor, string> = {
  green: 'bg-tint-button',
  orange: 'bg-orange',
  red: 'bg-red',
  blue: 'bg-blue',
  purple: 'bg-purple',
  pink: 'bg-pink',
  teal: 'bg-teal',
  gray: 'bg-[#8e8e93]',
}

/** Settings / Health style rounded-square icon tile with a white glyph. */
export function IconTile({ icon: Icon, color = 'green', size = 29 }: { icon: LucideIcon; color?: TileColor; size?: number }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-tile text-white ${BG[color]}`}
      style={{ width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.62)} strokeWidth={2.2} />
    </span>
  )
}

const AVATAR_COLORS: TileColor[] = ['green', 'blue', 'orange', 'purple', 'pink', 'teal']

export function avatarColor(seed: string): TileColor {
  let hash = 0
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? 'green'
}

/** Contacts-style monogram. */
export function Avatar({ name, seed, size = 32 }: { name: string; seed: string; size?: number }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${BG[avatarColor(seed)]}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initials || '?'}
    </span>
  )
}
