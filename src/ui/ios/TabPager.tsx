import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useReducedMotion } from '../../lib/motion'

const LOCK = 10 // px before deciding horizontal vs vertical
const EDGE = 28 // px from the screen edge where a swipe always means "change tab"

/**
 * Swipe between tabs. Each tab is a full-height page with its own scroll position. The page follows
 * the finger 1:1, rubber-bands past the first and last tab, and a flick or a drag past a third of the
 * screen settles on the neighbouring tab with the release velocity carried through (apple-design §2-6).
 *
 * Rows with their own swipe actions keep them: a swipe that starts on a row only changes tab when it
 * starts at the very edge of the screen.
 */
export function TabPager<K extends string>({
  keys,
  current,
  onChange,
  render,
  pageRef,
}: {
  keys: readonly K[]
  current: K
  onChange: (next: K) => void
  render: (key: K) => ReactNode
  /** Receives each page's scroll element (for scroll-to-top). */
  pageRef?: (key: K, el: HTMLDivElement | null) => void
}) {
  const index = Math.max(0, keys.indexOf(current))
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const g = useRef<{ x: number; y: number; t: number; lastX: number; lastT: number; v: number; lock: 'h' | 'v' | null; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const reduceMotion = useReducedMotion()
  // Reduce Motion: a new tab doesn't slide in; the track jumps there. A tapped tab fades in
  // (page-fade); a swiped-to tab was already in view under the finger, so it just stays. A swipe
  // that stays on the same tab glides back, finishing what the finger started.
  const shownIndex = useRef(index)
  const tabChanged = shownIndex.current !== index
  const fromSwipe = useRef(false)
  const [fadingIn, setFadingIn] = useState<K | null>(null)
  // Layout effect, so the fade starts before the new page is ever painted at full opacity.
  useLayoutEffect(() => {
    if (shownIndex.current === index) return
    const key = keys[index]
    setFadingIn(reduceMotion && !fromSwipe.current && key !== undefined ? key : null)
    fromSwipe.current = false
    shownIndex.current = index
  }, [index, keys, reduceMotion])

  // Keep the settled position correct on rotation / resize.
  useEffect(() => {
    const onResize = () => setDragX(0)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const width = () => rootRef.current?.offsetWidth ?? window.innerWidth

  const onPointerDownCapture = (e: ReactPointerEvent) => {
    // A new touch means any click from the previous swipe has come and gone (or never will):
    // never let a stale flag swallow this tap.
    suppressClick.current = false
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, select, [data-no-pager]')) return
    const atEdge = e.clientX < EDGE || e.clientX > width() - EDGE
    const onRow = target.closest('[data-swipe-row]') !== null
    if (onRow && !atEdge) return
    g.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, lastX: e.clientX, lastT: e.timeStamp, v: 0, lock: null, moved: false }
    // An edge swipe on a row belongs to the pager, not the row.
    if (onRow) e.stopPropagation()
  }

  const onPointerMoveCapture = (e: ReactPointerEvent) => {
    const s = g.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.lock) {
      if (Math.abs(dx) > LOCK && Math.abs(dx) > Math.abs(dy) * 1.2) {
        s.lock = 'h'
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        setDragging(true)
      } else if (Math.abs(dy) > LOCK) {
        s.lock = 'v'
        g.current = null
        return
      } else {
        return
      }
    }
    e.stopPropagation()
    s.moved = true
    const dt = Math.max(1, e.timeStamp - s.lastT)
    s.v = (e.clientX - s.lastX) / dt
    s.lastX = e.clientX
    s.lastT = e.timeStamp
    // Rubber-band past the first and last tab.
    const pastStart = index === 0 && dx > 0
    const pastEnd = index === keys.length - 1 && dx < 0
    setDragX(pastStart || pastEnd ? (dx * 60) / (60 + Math.abs(dx) * 0.5) : dx)
  }

  const finish = () => {
    const s = g.current
    g.current = null
    if (!s || s.lock !== 'h') return
    setDragging(false)
    suppressClick.current = s.moved
    // Project where the flick would come to rest, then pick the nearest neighbour.
    const projected = dragX + s.v * 180
    const w = width()
    let next = index
    if (projected < -w / 3 && index < keys.length - 1) next = index + 1
    else if (projected > w / 3 && index > 0) next = index - 1
    setDragX(0)
    if (next !== index) {
      const key = keys[next]
      fromSwipe.current = true
      if (key) onChange(key)
    }
  }

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 overflow-hidden touch-pan-y"
      onPointerDownCapture={onPointerDownCapture}
      onPointerMoveCapture={onPointerMoveCapture}
      onPointerUp={finish}
      onPointerCancel={finish}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.stopPropagation()
          e.preventDefault()
          suppressClick.current = false
        }
      }}
    >
      <div
        className="flex h-full"
        style={{
          width: `${keys.length * 100}%`,
          transform: `translate3d(calc(${(-index * 100) / keys.length}% + ${dragX}px), 0, 0)`,
          // While the new page fades in, the track must not glide (the fade re-renders right after the jump).
          transition: dragging || (reduceMotion && (tabChanged || fadingIn !== null)) ? 'none' : reduceMotion ? 'transform 200ms ease-out' : 'transform 420ms var(--ease-ios)',
          willChange: dragging ? 'transform' : undefined,
        }}
      >
        {keys.map((key) => {
          const active = key === current
          return (
            <div
              key={key}
              ref={(el) => pageRef?.(key, el)}
              data-scroll-root
              role="tabpanel"
              id={`panel-${key}`}
              aria-hidden={!active}
              inert={!active}
              className="h-full shrink-0 touch-pan-y overflow-y-auto overscroll-contain"
              style={{ width: `${100 / keys.length}%`, animation: fadingIn === key ? 'page-fade 200ms ease-out' : undefined }}
              onAnimationEnd={(e) => {
                if (e.target === e.currentTarget) setFadingIn(null)
              }}
            >
              {render(key)}
            </div>
          )
        })}
      </div>
    </div>
  )
}
