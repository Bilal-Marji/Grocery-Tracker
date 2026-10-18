import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { playSound } from '../../lib/sound'

export interface SwipeAction {
  label: string
  icon: LucideIcon
  /** Tailwind background class, e.g. "bg-red". */
  color: string
  onAction: () => void
}

const ACTION_W = 76
const LOCK = 10 // px of movement before deciding horizontal vs vertical (hysteresis)
// Row and buttons settle together on one curve without overshoot, so no gap ever opens between them.
const SNAP = '350ms var(--ease-ios)'

/**
 * Reminders-style swipe actions. Swipe left for trailing actions, right for leading ones; a long
 * swipe commits the first action straight away. Vertical scrolling stays native (touch-action: pan-y).
 */
export function SwipeRow({
  leading = [],
  trailing = [],
  children,
}: {
  leading?: SwipeAction[]
  trailing?: SwipeAction[]
  children: ReactNode
}) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)
  const g = useRef<{ x: number; y: number; base: number; lock: 'h' | 'v' | null; moved: boolean } | null>(null)
  const suppressClick = useRef(false)

  const leadW = leading.length * ACTION_W
  const trailW = trailing.length * ACTION_W

  const rubber = (x: number, limit: number) => {
    const over = Math.abs(x) - limit
    if (over <= 0) return x
    return Math.sign(x) * (limit + (over * 0.55 * 120) / (120 + over))
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    suppressClick.current = false // a stale flag from an earlier swipe must not eat this tap
    g.current = { x: e.clientX, y: e.clientY, base: offset, lock: null, moved: false }
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const s = g.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.lock) {
      if (Math.abs(dx) > LOCK && Math.abs(dx) > Math.abs(dy)) {
        s.lock = 'h'
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        setDragging(true)
      } else if (Math.abs(dy) > LOCK) {
        s.lock = 'v'
      }
    }
    if (s.lock !== 'h') return
    s.moved = true
    const width = rowRef.current?.offsetWidth ?? 360
    let x = s.base + dx
    if (x > 0 && !leading.length) x = 0
    if (x < 0 && !trailing.length) x = 0
    setOffset(rubber(x, x > 0 ? Math.max(leadW, width * 0.75) : Math.max(trailW, width * 0.75)))
  }
  const finish = () => {
    const s = g.current
    g.current = null
    setDragging(false)
    if (!s || s.lock !== 'h') return
    suppressClick.current = s.moved
    const width = rowRef.current?.offsetWidth ?? 360
    if (offset > width * 0.6 && leading[0]) {
      commit(leading[0])
    } else if (offset < -width * 0.6 && trailing[0]) {
      commit(trailing[0])
    } else if (offset > leadW / 2) {
      setOffset(leadW)
    } else if (offset < -trailW / 2) {
      setOffset(-trailW)
    } else {
      setOffset(0)
    }
  }
  const commit = (action: SwipeAction) => {
    playSound('select')
    setOffset(0)
    action.onAction()
  }

  const reveal = (side: 'left' | 'right') => (side === 'left' ? Math.max(0, offset) : Math.max(0, -offset))

  const renderActions = (actions: SwipeAction[], side: 'left' | 'right') => (
    <div
      className={`absolute inset-y-0 flex overflow-hidden ${side === 'left' ? 'left-0' : 'right-0 flex-row-reverse'}`}
      aria-hidden={offset === 0}
      style={{ width: reveal(side), transition: dragging ? 'none' : `width ${SNAP}` }}
    >
      {actions.map((a, i) => {
        // The buttons' colour always fills exactly what the swipe revealed (no grey gap): they share
        // the space while it is narrower than all of them, and the first action, the one a long swipe
        // commits, takes everything beyond that. Icons and labels never stretch; they stay pinned to
        // the edge next to the row so they travel with your finger, like iOS.
        const total = actions.length * ACTION_W
        const shown = reveal(side)
        const width = ACTION_W * Math.min(1, shown / total) + (i === 0 ? Math.max(0, shown - total) : 0)
        return (
          <button
            key={a.label}
            type="button"
            tabIndex={offset === 0 ? -1 : 0}
            onClick={() => commit(a)}
            className={`relative h-full shrink-0 overflow-hidden text-caption font-semibold text-white ${a.color}`}
            style={{ width, transition: dragging ? 'none' : `width ${SNAP}` }}
          >
            <span
              className={`absolute inset-y-0 flex flex-col items-center justify-center gap-1 ${side === 'left' ? 'right-0' : 'left-0'}`}
              style={{ width: ACTION_W }}
            >
              <a.icon aria-hidden size={20} strokeWidth={2.4} />
              {a.label}
            </span>
          </button>
        )
      })}
    </div>
  )

  return (
    <div ref={rowRef} data-swipe-row className="group/cell relative overflow-hidden">
      {leading.length > 0 && renderActions(leading, 'left')}
      {trailing.length > 0 && renderActions(trailing, 'right')}
      <div
        // While swiping, the row keeps its normal background instead of the grey tap highlight.
        className={`relative bg-surface touch-pan-y ${dragging || offset !== 0 ? '[&_button]:!bg-surface' : ''}`}
        style={{ transform: `translateX(${offset}px)`, transition: dragging ? 'none' : `transform ${SNAP}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            // The click that ends a swipe is not a tap.
            e.stopPropagation()
            e.preventDefault()
            suppressClick.current = false
          } else if (offset !== 0) {
            // Tapping an open row closes it instead of opening it.
            e.stopPropagation()
            e.preventDefault()
            setOffset(0)
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
