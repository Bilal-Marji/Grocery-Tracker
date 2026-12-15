import { describe, expect, it } from 'vitest'
import { foldStock, type EventType, type InventoryEvent } from './stock'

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
