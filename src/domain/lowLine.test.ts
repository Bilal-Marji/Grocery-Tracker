import { describe, expect, it } from 'vitest'
import { householdLowLine } from './lowLine'
import { foldStock, type InventoryEvent } from './stock'

const eggs = { minOnHand: 0, baseUnit: 'count' as const, packageQty: 12 }
const milk = { minOnHand: 0, baseUnit: 'ml' as const, packageQty: 2000 }
const loaf = { minOnHand: 0, baseUnit: 'count' as const, packageQty: 1 }

describe('household low line', () => {
  it('falls back to a sane line when the household size or package size is not a number', () => {
    expect(householdLowLine(milk, Number.NaN)).toBe(500)
    expect(householdLowLine(eggs, Number.NaN)).toBe(3)
    expect(householdLowLine({ ...milk, packageQty: Number.NaN }, 2)).toBe(0)
    expect(householdLowLine({ ...loaf, packageQty: Number.POSITIVE_INFINITY }, 2)).toBe(1)
  })

  it('grows with the household', () => {
    expect(householdLowLine(eggs, 2)).toBe(3)
    expect(householdLowLine(eggs, 4)).toBe(6)
    expect(householdLowLine(milk, 4)).toBe(1000)
  })

  it('never exceeds one package', () => {
    expect(householdLowLine(milk, 12)).toBe(2000)
  })

  it('rounds whole items and keeps at least one, so the last loaf counts as low', () => {
    expect(householdLowLine(loaf, 4)).toBe(1)
    expect(householdLowLine(eggs, 1)).toBe(2)
  })

  it('lets a hand-set minimum win', () => {
    expect(householdLowLine({ ...eggs, minOnHand: 4 }, 4)).toBe(4)
  })
})

describe('automatic running-low flag', () => {
  const at = (d: number) => `2026-10-${String(d).padStart(2, '0')}T12:00:00.000Z`
  const ev = (id: string, type: InventoryEvent['type'], qtyBase: number | null, d: number): InventoryEvent => ({
    id,
    itemId: 'eggs',
    type,
    qtyBase,
    occurredAt: at(d),
    recordedAt: at(d),
    memberId: 'u1',
    voidsEventId: null,
  })
  const item = { id: 'eggs', minOnHand: 0, lowLine: householdLowLine(eggs, 4) }

  it('turns low on its own as eggs get used up', () => {
    expect(foldStock(item, [ev('a', 'count', 12, 1), ev('b', 'use', 5, 2)]).status).toBe('ok')
    expect(foldStock(item, [ev('a', 'count', 12, 1), ev('b', 'use', 6, 2)]).status).toBe('low')
  })

  it('clears "running low" when a count shows there is plenty', () => {
    expect(foldStock(item, [ev('a', 'low', null, 1), ev('b', 'count', 10, 2)]).status).toBe('ok')
  })

  it('stays low when the new count is still low for this household', () => {
    expect(foldStock(item, [ev('a', 'low', null, 1), ev('b', 'count', 4, 2)]).status).toBe('low')
  })
})
