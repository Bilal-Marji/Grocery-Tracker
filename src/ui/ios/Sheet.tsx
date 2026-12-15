import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { playSound } from '../../lib/sound'
import { useReducedMotion } from '../../lib/motion'

// How many sheets are up. While any is, the app behind them is inert, so VoiceOver and the keyboard
// stay inside the sheet (sheets render in a portal next to #root, never inside it).
let openSheets = 0
function setAppInert(change: 1 | -1) {
  openSheets = Math.max(0, openSheets + change)
  document.getElementById('root')?.toggleAttribute('inert', openSheets > 0)
}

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
  const openerRef = useRef<HTMLElement | null>(null)
  const reduceMotion = useReducedMotion()
  const drag = useRef<{ startY: number; lastY: number; lastT: number; velocity: number } | null>(null)

  useEffect(() => {
    if (open) {
      // Remember what opened the sheet, so focus can go back there when it closes. Never a text
      // field: focusing one again on close would bring the iPhone keyboard back up.
      const active = document.activeElement
      openerRef.current = active instanceof HTMLElement && !active.matches('input, textarea, select, [contenteditable]') ? active : null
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

  const visible = shown && open

  // Move focus into the sheet once it is up (VoiceOver starts reading it), unless a field inside
  // already took it, and hand focus back to whatever opened it afterwards.
  useEffect(() => {
    if (!visible) return
    setAppInert(1)
    const panel = panelRef.current
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    return () => {
      setAppInert(-1)
      const opener = openerRef.current
      const active = document.activeElement
      if (opener?.isConnected && (!active || active === document.body || panel?.contains(active))) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [visible])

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

  // Reduce Motion: the sheet fades in and out where it rests instead of rising. A drag still
  // follows the finger, then the sheet fades from wherever it was let go.
  const panelMotion = reduceMotion
    ? {
        transform: `translateY(${dragY}px)`,
        opacity: visible ? 1 : 0,
        // Only a sheet that is up glides back after a short drag; a hidden one never slides into place.
        transition: dragging ? 'none' : visible ? 'opacity 250ms ease-out, transform 200ms ease-out' : 'opacity 250ms ease-out',
      }
    : { transform: `translateY(${visible ? `${dragY}px` : '100%'})`, transition: dragging ? 'none' : 'transform 420ms var(--ease-ios)' }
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
        tabIndex={-1}
        className="absolute outline-none inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-xl flex-col rounded-t-[28px] bg-bg shadow-card"
        style={panelMotion}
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
