import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A top-level iOS screen: Large Title that collapses into a translucent inline navigation bar
 * once it scrolls under the status bar (UINavigationBar prefersLargeTitles behaviour).
 * Scrolls inside the nearest [data-scroll-root] (each tab page has its own, so tabs keep their
 * scroll positions), or the window when there is none.
 */
export function LargeTitleScreen({
  title,
  subtitle,
  leading,
  trailing,
  children,
  bottomInset = false,
}: {
  title: string
  subtitle?: ReactNode
  /** A back button on the left of the bar. */
  leading?: ReactNode
  trailing?: ReactNode
  children: ReactNode
  /** Leave room for the floating tab bar. */
  bottomInset?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    let frame = 0
    // Compact once the large title has slid fully under the inline bar.
    const update = () => {
      frame = 0
      const title = titleRef.current?.getBoundingClientRect()
      const bar = barRef.current?.getBoundingClientRect()
      if (title && bar) setCompact(title.bottom <= bar.bottom)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    const scroller: HTMLElement | Window = rootRef.current?.closest<HTMLElement>('[data-scroll-root]') ?? window
    scroller.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div ref={rootRef} className="min-h-full">
      <header
        className={`sticky inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)] transition-[background-color,box-shadow,backdrop-filter] duration-200 ${
          compact ? 'bg-material shadow-[0_0.5px_0_var(--ios-separator)] backdrop-blur-xl backdrop-saturate-[1.8]' : 'bg-transparent'
        }`}
      >
        <div ref={barRef} className="mx-auto flex h-11 max-w-xl items-center justify-end px-4">
          <span
            aria-hidden={!compact}
            className={`absolute inset-x-16 truncate text-center text-headline font-semibold transition-opacity duration-200 ${compact ? 'opacity-100' : 'opacity-0'}`}
          >
            {title}
          </span>
          {leading && <div className="relative mr-auto">{leading}</div>}
          {trailing}
        </div>
      </header>

      <main
        className={`mx-auto flex max-w-xl flex-col gap-8 px-4 ${
          bottomInset ? 'pb-[calc(env(safe-area-inset-bottom)+108px)]' : 'pb-[calc(env(safe-area-inset-bottom)+32px)]'
        }`}
      >
        <div className="-mb-3 px-1">
          <h1 ref={titleRef} className="text-largetitle font-bold">
            {title}
          </h1>
          {subtitle && <p className="mt-0.5 text-subhead text-label-2">{subtitle}</p>}
        </div>
        {children}
      </main>
    </div>
  )
}

/** Full-screen centred message (loading, fatal error). */
export function CenteredScreen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-8 py-[env(safe-area-inset-top)] text-center text-label-2">
      {children}
    </div>
  )
}

/** Launch-style placeholder while the session or household loads: the app icon, nothing else. */
export function LaunchScreen() {
  return (
    <CenteredScreen>
      <img src="/pwa-192x192.png" alt="" className="size-20 animate-pulse rounded-[22%] opacity-90" />
      <span className="sr-only">Loading</span>
    </CenteredScreen>
  )
}
