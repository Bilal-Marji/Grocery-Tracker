import { BatteryFull, Signal, Wifi } from 'lucide-react'

/** App screens captured from the dev preview's sample household (public/welcome, light and dark). */
export type Shot = 'list' | 'today' | 'pantry' | 'item' | 'trip'

/**
 * A real Groceries screen in an iPhone frame. The screenshot follows the visitor's light or dark
 * setting. Sizes are in container units so the frame keeps its proportions at any width.
 */
export function Device({ shot, label, priority = false, className = '' }: { shot: Shot; label: string; priority?: boolean; className?: string }) {
  return (
    <figure className={`[container-type:inline-size] ${className}`}>
      <div className="rounded-[14cqw] bg-[#1c1c1e] p-[3cqw] shadow-card ring-1 ring-black/5 dark:ring-white/15">
        <div className="relative overflow-hidden rounded-[11cqw] bg-bg [container-type:inline-size]">
          <picture>
            <source srcSet={`/welcome/${shot}-dark.webp`} media="(prefers-color-scheme: dark)" />
            <img
              src={`/welcome/${shot}-light.webp`}
              alt={label}
              width={780}
              height={1688}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              draggable={false}
              className="block h-auto w-full"
            />
          </picture>
          <StatusBar />
        </div>
      </div>
    </figure>
  )
}

/** The status bar and Dynamic Island the screenshots leave room for (sized to the screen width). */
function StatusBar() {
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 flex h-[12cqw] items-center justify-between px-[8cqw] pt-[1.2cqw] text-label">
      <span className="tabular text-[4.2cqw] leading-none font-semibold tracking-tight">9:41</span>
      <span className="absolute top-[2.6cqw] left-1/2 h-[9cqw] w-[30cqw] -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-[1.4cqw]">
        <Signal className="size-[4.4cqw]" strokeWidth={2.6} />
        <Wifi className="size-[4.4cqw]" strokeWidth={2.6} />
        <BatteryFull className="size-[5.6cqw]" strokeWidth={2.2} />
      </span>
    </div>
  )
}
