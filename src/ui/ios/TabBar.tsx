import type { LucideIcon } from 'lucide-react'
import { playSound } from '../../lib/sound'

export interface Tab<K extends string> {
  key: K
  label: string
  icon: LucideIcon
  /** Red count badge on the icon, like iOS; hidden when 0. */
  badge?: number
}

/** Floating glass capsule tab bar (iOS 26 style). Tabs are sections, never actions. */
export function TabBar<K extends string>({ tabs, current, onChange }: { tabs: Tab<K>[]; current: K; onChange: (key: K) => void }) {
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-6 pb-[max(env(safe-area-inset-bottom),12px)]"
    >
      <div role="tablist" className="flex w-full max-w-sm gap-1 rounded-full bg-material p-1.5 shadow-card ring-[0.5px] ring-separator backdrop-blur-xl backdrop-saturate-[1.8]">
        {tabs.map(({ key, label, icon: Icon, badge }) => {
          const selected = key === current
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`tab-${key}`}
              aria-controls={`panel-${key}`}
              aria-selected={selected}
              onPointerDown={() => playSound('select')}
              onClick={() => onChange(key)}
              className={`press flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-caption font-semibold ${
                selected ? 'bg-fill text-tint' : 'text-label'
              }`}
            >
              <span className="relative">
                <Icon aria-hidden size={24} strokeWidth={selected ? 2.4 : 2} />
                {badge ? (
                  <span className="absolute -top-1.5 -right-2.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-1 text-[11px] leading-none font-semibold text-white tabular">
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </span>
              {label}
              {badge ? <span className="sr-only">, {badge} items</span> : null}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
