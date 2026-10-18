// Action logs written by scripts/record.mjs next to each clip: when and where every tap, swipe, scroll
// and keystroke happened, in seconds of the clip and CSS pixels of the phone screen.
import setup from '../public/footage/setup.json'
import add from '../public/footage/add.json'
import swipe from '../public/footage/swipe.json'
import predict from '../public/footage/predict.json'
import check from '../public/footage/check.json'
import list from '../public/footage/list.json'
import trip from '../public/footage/trip.json'
import household from '../public/footage/household.json'
import dark from '../public/footage/dark.json'

export type ClipEvent = {
  t: number
  type: string
  label?: string
  x?: number
  y?: number
  x2?: number
  y2?: number
  ms?: number
  dy?: number
  text?: string
}

type ClipLog = { name: string; duration: number; events: ClipEvent[] }

export const CLIPS = { setup, add, swipe, predict, check, list, trip, household, dark } as Record<string, ClipLog>
export type ClipName = 'setup' | 'add' | 'swipe' | 'predict' | 'check' | 'list' | 'trip' | 'household' | 'dark'

export type Gesture = {
  kind: 'tap' | 'swipe' | 'scroll'
  start: number
  end: number
  from: [number, number]
  to: [number, number]
  label: string
}

/** Turns the raw log into finger gestures: where the finger goes down, moves, and lifts. */
export function gestures(events: ClipEvent[]): Gesture[] {
  const out: Gesture[] = []
  for (const e of events) {
    if (e.x == null || e.y == null) continue
    if (e.type === 'tap') out.push({ kind: 'tap', start: e.t, end: e.t + 0.1, from: [e.x, e.y], to: [e.x, e.y], label: e.label ?? '' })
    if (e.type === 'swipe') out.push({ kind: 'swipe', start: e.t, end: e.t + (e.ms ?? 400) / 1000, from: [e.x, e.y], to: [e.x2 ?? e.x, e.y2 ?? e.y], label: e.label ?? '' })
    if (e.type === 'scroll') {
      // A mouse wheel in the recording, shown as the finger drag that would do the same on a phone.
      const drag = Math.sign(e.dy ?? 0) * Math.min(240, Math.abs(e.dy ?? 0) * 0.55)
      out.push({ kind: 'scroll', start: e.t, end: e.t + 0.38, from: [e.x, e.y + drag / 2], to: [e.x, e.y - drag / 2], label: e.label ?? '' })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)
const easeOut = (k: number) => 1 - Math.pow(1 - k, 2)
const clamp01 = (k: number) => Math.max(0, Math.min(1, k))

export type FingerState = { x: number; y: number; press: number; opacity: number; ripple: number | null; trail: [number, number] | null }

const GLIDE = 0.5 // seconds the finger takes to travel to the next spot
const STAY = 1.7 // gaps shorter than this keep the finger on screen
const FADE = 0.18

/** Where the finger is at clip time `s` (seconds), whether it is pressing, and how visible it is. */
export function fingerAt(g: Gesture[], s: number): FingerState | null {
  if (g.length === 0) return null
  let x = g[0].from[0]
  let y = g[0].from[1]
  let trail: [number, number] | null = null
  const active = g.find((it) => s >= it.start && s <= it.end)
  if (active) {
    const k = clamp01((s - active.start) / (active.end - active.start))
    const e = active.kind === 'swipe' ? easeOut(k) : easeInOut(k)
    x = active.from[0] + (active.to[0] - active.from[0]) * e
    y = active.from[1] + (active.to[1] - active.from[1]) * e
    if (active.kind !== 'tap') trail = active.from
  } else {
    const prev = [...g].reverse().find((it) => it.end < s)
    const next = g.find((it) => it.start > s)
    if (prev && next && next.start - prev.end < STAY) {
      const k = clamp01((s - Math.max(prev.end, next.start - GLIDE)) / Math.min(GLIDE, next.start - prev.end))
      const e = easeInOut(k)
      x = prev.to[0] + (next.from[0] - prev.to[0]) * e
      y = prev.to[1] + (next.from[1] - prev.to[1]) * e
    } else if (prev && (!next || s - prev.end < next.start - s)) {
      x = prev.to[0]
      y = prev.to[1]
    } else if (next) {
      x = next.from[0]
      y = next.from[1]
    }
  }

  // Visible around gestures and across short gaps between them, fading in and out at the edges.
  let opacity = 0
  for (let i = 0; i < g.length; i++) {
    const it = g[i]
    const inStart = it.start - 0.4
    let outEnd = it.end + 0.45
    const nxt = g[i + 1]
    if (nxt && nxt.start - it.end < STAY) outEnd = nxt.start
    const v = Math.min(clamp01((s - inStart) / FADE), clamp01((outEnd - s) / FADE))
    opacity = Math.max(opacity, v)
  }
  if (opacity <= 0) return null

  // How far the finger is pressed in (0 to 1), easing in just before contact and out after lifting.
  let press = 0
  for (const it of g) {
    const v = Math.min(clamp01((s - (it.start - 0.06)) / 0.06), clamp01((it.end + 0.08 - s) / 0.08))
    press = Math.max(press, v)
  }

  // A ripple for taps, from the moment of the press.
  const tap = [...g].reverse().find((it) => it.kind === 'tap' && s >= it.start && s - it.start < 0.5)
  const ripple = tap ? (s - tap.start) / 0.5 : null
  return { x, y, press, opacity, ripple, trail }
}
