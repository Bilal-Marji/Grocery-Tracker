import { describe, expect, it } from 'vitest'
import { foldStock, ranOutAt, type EventType, type InventoryEvent } from './stock'

const milk = { id: 'milk', minOnHand: 0 }
let seq = 0

function ev(type: EventType, qtyBase: number | null, day: number, extra: Partial<InventoryEvent> = {}): InventoryEvent {
  seq += 1
  const at = `2026-10-${String(day).padStart(2, '0')}T12:00:00.000Z`
  return { id: `e${seq}`, itemId: 'milk', type, qtyBase, occurredAt: at, recordedAt: at, memberId: 'u1', voidsEventId: null, ...extra }
}

describe('stock fold', () => {
  it('treats "plenty" as a minimum: raises a lower amount, keeps a higher one', () => {
    expect(foldStock(milk, [ev('count', 500, 1), ev('plenty', 4000, 2)]).qty).toBe(4000)
    expect(foldStock(milk, [ev('count', 6000, 1), ev('plenty', 4000, 2)]).qty).toBe(6000)
    expect(foldStock(milk, [ev('plenty', 4000, 2)]).status).toBe('ok')
    const low = foldStock(milk, [ev('count', 500, 1), ev('low', null, 2), ev('plenty', 4000, 3)])
    expect(low.status).toBe('ok')
  })

  it('is unknown before anyone logs anything', () => {
    expect(foldStock(milk, []).status).toBe('unknown')
  })

  it('adds purchases and subtracts uses, never below zero', () => {
    const s = foldStock(milk, [ev('purchase', 2000, 1), ev('use', 500, 2), ev('use', 5000, 3)])
    expect(s.qty).toBe(0)
    expect(s.status).toBe('out')
  })

  it('treats a count as the new truth', () => {
    const s = foldStock(milk, [ev('purchase', 2000, 1), ev('count', 600, 2), ev('use', 100, 3)])
    expect(s.qty).toBe(500)
    expect(s.status).toBe('ok')
  })

  it('marks finished items out and clears "low" on the next purchase', () => {
    expect(foldStock(milk, [ev('purchase', 2000, 1), ev('empty', null, 2)]).status).toBe('out')
    const s = foldStock(milk, [ev('low', null, 1), ev('purchase', 2000, 2)])
    expect(s.status).toBe('ok')
    expect(s.qty).toBe(2000)
  })

  it('keeps "running low" until a purchase or count', () => {
    expect(foldStock(milk, [ev('purchase', 2000, 1), ev('low', null, 2), ev('use', 100, 3)]).status).toBe('low')
    expect(foldStock(milk, [ev('low', null, 1)]).status).toBe('low')
  })

  it('uses the minimum on hand as a low line', () => {
    expect(foldStock({ id: 'milk', minOnHand: 1000 }, [ev('purchase', 1000, 1)]).status).toBe('low')
  })

  it('ignores voided events exactly as if they never happened', () => {
    const wrong = ev('empty', null, 2)
    const withVoid = [ev('purchase', 2000, 1), wrong, ev('void', null, 3, { voidsEventId: wrong.id })]
    const s = foldStock(milk, withVoid)
    expect(s.qty).toBe(2000)
    expect(s.status).toBe('ok')
  })

  it('orders by when things happened, not when they were recorded', () => {
    const late = ev('empty', null, 1, { recordedAt: '2026-10-09T12:00:00.000Z' })
    expect(foldStock(milk, [ev('purchase', 2000, 5), late]).status).toBe('ok')
  })

  it('does not change stock for "lasted" reports', () => {
    expect(foldStock(milk, [ev('purchase', 2000, 1), ev('lasted', 2000, 4)]).qty).toBe(2000)
  })

  it('restores an event when its void is itself voided (undo the undo)', () => {
    const use = ev('use', 500, 2)
    const undo = ev('void', null, 3, { voidsEventId: use.id })
    const redo = ev('void', null, 4, { voidsEventId: undo.id })
    expect(foldStock(milk, [ev('purchase', 2000, 1), use, undo, redo]).qty).toBe(1500)
  })

  it('never goes negative or NaN from bad quantities', () => {
    expect(foldStock(milk, [ev('count', -300, 1)]).qty).toBe(0)
    expect(foldStock(milk, [ev('purchase', Number.NaN, 1)]).qty).toBe(0)
    expect(foldStock(milk, [ev('purchase', 1000, 1), ev('use', -500, 2)]).qty).toBe(1000)
  })
})

describe('back-dated "all gone"', () => {
  const at = (day: number, hour = 12) => Date.parse(`2026-10-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`)
  const empty = (ms: number) => ({ ...ev('empty', null, 1), occurredAt: new Date(ms).toISOString(), recordedAt: new Date(at(20)).toISOString() })

  it('keeps the chosen time when it is after the latest purchase or count', () => {
    const events = [ev('purchase', 2000, 10)]
    expect(ranOutAt('milk', events, at(18), at(20))).toEqual({ ms: at(18), adjusted: false })
    expect(ranOutAt('milk', [], at(18), at(20))).toEqual({ ms: at(18), adjusted: false })
  })

  it('moves a time before the latest purchase to midway between it and now, so the item reads as gone', () => {
    // Bought on the 19th at noon; "a few days ago" from the 20th at noon would be the 17th.
    const events = [ev('purchase', 2000, 10), ev('purchase', 2000, 19)]
    const when = ranOutAt('milk', events, at(17), at(20))
    expect(when).toEqual({ ms: at(20, 0), adjusted: true })
    expect(foldStock(milk, [...events, empty(when.ms)]).status).toBe('out')
    // The old behaviour: dated before the purchase, the purchase wins and it still looks stocked.
    expect(foldStock(milk, [...events, empty(at(17))]).status).toBe('ok')
  })

  it('also respects a count, and ignores purchases that were undone', () => {
    const counted = [ev('count', 1000, 19)]
    expect(ranOutAt('milk', counted, at(17), at(20)).adjusted).toBe(true)
    const bought = ev('purchase', 2000, 19)
    const undone = [ev('purchase', 2000, 10), bought, ev('void', null, 19, { voidsEventId: bought.id })]
    expect(ranOutAt('milk', undone, at(17), at(20))).toEqual({ ms: at(17), adjusted: false })
  })

  it('also respects a "plenty" from the quick check', () => {
    const events = [ev('count', 1000, 10), ev('plenty', 1000, 19)]
    const when = ranOutAt('milk', events, at(17), at(20))
    expect(when.adjusted).toBe(true)
    expect(foldStock(milk, [...events, empty(when.ms)]).status).toBe('out')
  })

  it('still reads as gone when the purchase is dated after now (a phone clock off)', () => {
    const events = [ev('purchase', 2000, 21)]
    const when = ranOutAt('milk', events, at(17), at(20))
    expect(when.adjusted).toBe(true)
    expect(foldStock(milk, [...events, empty(when.ms)]).status).toBe('out')
  })

  it('only looks at this item', () => {
    const other = { ...ev('purchase', 2000, 19), itemId: 'bread' }
    expect(ranOutAt('milk', [other], at(17), at(20)).adjusted).toBe(false)
  })
})
