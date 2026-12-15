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

/**
 * Loading skeleton while the session or household loads: the empty shape of Today (large title,
 * three summary cards, the tab bar), with a highlight sweeping across each shape (a gentle pulse
 * with Reduce Motion). The installed app's launch images in public/launch are screenshots of this
 * (`npm run launch-images`), so opening hands over without a jump. `still` stops all of it for
 * those screenshots.
 */
export function LaunchScreen({ still = false }: { still?: boolean }) {
  const bar = `rounded-full bg-skeleton ${still ? '' : 'shimmer'}`
  const card = 'flex flex-col gap-3 rounded-group bg-surface px-4 py-3.5'
  return (
    <div className="min-h-dvh" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div aria-hidden className={still ? undefined : 'reduce-motion:animate-pulse'}>
        <div className="box-content h-11 pt-[env(safe-area-inset-top)]" />
        {/* Sizes follow Today's usual layout (title, date, greeting, Next Trip, Quick check, Grocery List). */}
        <div className="mx-auto flex max-w-xl flex-col gap-8 px-4">
          <div className="-mb-3 px-1">
            <div className="flex h-[41px] items-center">
              <div className={`h-8 w-32 ${bar}`} />
            </div>
            <div className="mt-0.5 flex h-5 items-center">
              <div className={`h-3 w-44 ${bar}`} />
            </div>
          </div>
          <div className="-mt-4 flex h-[22px] items-center px-1">
            <div className={`h-3.5 w-64 max-w-full ${bar}`} />
          </div>
          <div className={`${card} h-[227px]`}>
            <div className={`h-3.5 w-24 ${bar}`} />
            <div className={`h-7 w-32 ${bar}`} />
            <div className={`-mt-1 h-3 w-36 ${bar}`} />
            <div className={`mt-1 h-[50px] ${bar}`} />
            <div className={`mt-2 h-3 w-full ${bar}`} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex h-[18px] items-center px-4">
              <div className={`h-3 w-20 ${bar}`} />
            </div>
            <div className={`${card} h-[90px]`}>
              <div className={`h-3.5 w-28 ${bar}`} />
              <div className="flex gap-2">
                <div className={`h-9 flex-1 ${bar}`} />
                <div className={`h-9 flex-1 ${bar}`} />
                <div className={`h-9 flex-1 ${bar}`} />
              </div>
            </div>
            <div className="flex h-9 items-center px-4">
              <div className={`h-3 w-56 max-w-full ${bar}`} />
            </div>
          </div>
          <div className={`${card} h-[110px]`}>
            <div className={`h-3.5 w-28 ${bar}`} />
            <div className={`h-7 w-24 ${bar}`} />
            <div className={`h-3 w-48 ${bar}`} />
          </div>
        </div>
        <div className="fixed inset-x-0 bottom-0 flex justify-center px-6 pb-[max(env(safe-area-inset-bottom),12px)]">
          <div className="flex w-full max-w-sm gap-1 rounded-full bg-material p-1.5 shadow-card ring-[0.5px] ring-separator">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1.5">
                <div className={`size-6 ${bar}`} />
                <div className={`h-2 w-10 ${bar}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
