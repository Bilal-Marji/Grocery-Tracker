import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { playSound } from '../../lib/sound'

/**
 * iOS sheet: rises from the bottom over a dimmed, receding background. Drag the grabber or header
 * down to dismiss: it tracks the finger 1:1, rubber-bands upward, and a flick or a drag past a
 * third of its height closes it, carrying the release velocity into the exit (apple-design §3-6).
 */
export function Sheet({
  open,
  onClose,
  title,
  leading,
  trailing,
  children,
}: {
  open: boolean
  onClose: () => void
  title?: string
  leading?: ReactNode
  trailing?: ReactNode
  children: ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startY: number; lastY: number; lastT: number; velocity: number } | null>(null)

  useEffect(() => {
    if (open) {
      setMounted(true)
      setDragY(0)
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(id)
    }
    setShown(false)
    const t = setTimeout(() => setMounted(false), 420)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!mounted) return null

  const onPointerDown = (e: ReactPointerEvent) => {
    // Buttons in the header (Cancel, Done, Edit) stay buttons; only the bar itself drags.
    if ((e.target as HTMLElement).closest('button, a, input, select')) return
    drag.current = { startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, velocity: 0 }
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!dragging) {
      if (Math.abs(e.clientY - d.startY) < 4) return
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      setDragging(true)
    }
    const dt = Math.max(1, e.timeStamp - d.lastT)
    d.velocity = (e.clientY - d.lastY) / dt
    d.lastY = e.clientY
    d.lastT = e.timeStamp
    const dy = e.clientY - d.startY
    // Rubber-band when pulled upward past the resting position.
    setDragY(dy >= 0 ? dy : -(Math.abs(dy) * 30) / (30 + Math.abs(dy)))
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    setDragging(false)
    if (!d) return
    const height = panelRef.current?.offsetHeight ?? 600
    if (dragY > height / 3 || (d.velocity > 0.5 && dragY > 10)) {
      playSound('tap')
      onClose()
    } else {
      setDragY(0)
    }
  }

  const visible = shown && open
  const translate = visible ? `${dragY}px` : '100%'
  return createPortal(
    <div data-no-pager className={`fixed inset-0 z-50 ${visible ? '' : 'pointer-events-none'}`} role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        ref={panelRef}
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-xl flex-col rounded-t-[28px] bg-bg shadow-card"
        style={{
          transform: `translateY(${translate})`,
          transition: dragging ? 'none' : 'transform 420ms var(--ease-ios)',
        }}
      >
        <div
          className="shrink-0 touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="mx-auto mt-2 h-[5px] w-9 rounded-full bg-label-3" />
          <div className="grid min-h-12 grid-cols-[1fr_auto_1fr] items-center px-4">
            <div className="justify-self-start">{leading}</div>
            <h2 className="truncate text-center text-headline font-semibold">{title}</h2>
            <div className="justify-self-end">{trailing}</div>
          </div>
        </div>
        <div className="flex flex-col gap-8 overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+24px)]">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
