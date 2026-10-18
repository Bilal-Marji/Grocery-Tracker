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

  const renderActions = (actions: SwipeAction[], side: 'left' | 'right') => (
    <div className={`absolute inset-y-0 flex ${side === 'left' ? 'left-0' : 'right-0 flex-row-reverse'}`} aria-hidden={offset === 0}>
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          tabIndex={offset === 0 ? -1 : 0}
          onClick={() => commit(a)}
          className={`flex flex-col items-center justify-center gap-1 text-caption font-semibold text-white ${a.color}`}
          style={{ width: ACTION_W }}
        >
          <a.icon aria-hidden size={20} strokeWidth={2.4} />
          {a.label}
        </button>
      ))}
    </div>
  )

  return (
    <div ref={rowRef} className="group/cell relative overflow-hidden">
      {offset > 0 && renderActions(leading, 'left')}
      {offset < 0 && renderActions(trailing, 'right')}
      <div
        className="relative bg-surface touch-pan-y"
        style={{ transform: `translateX(${offset}px)`, transition: dragging ? 'none' : 'transform 380ms var(--ease-spring)' }}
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
