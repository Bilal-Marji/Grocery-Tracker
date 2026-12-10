import { describe, expect, it } from 'vitest'
import { planPackages, purchasedQty } from './packages'

const milk = { id: 'a', label: '2 L', qty: 2000, isDefault: true }
const small = { id: 'b', label: '1 L', qty: 1000, isDefault: false }

describe('planPackages', () => {
  it('does nothing when unchanged', () => {
    expect(planPackages([milk, small], [milk, small])).toEqual({ inserts: [], updates: [], deletes: [] })
  })
  it('adds a new size and deletes a removed one', () => {
    const p = planPackages([milk, small], [milk, { label: '4 L', qty: 4000, isDefault: false }])
    expect(p.deletes).toEqual(['b'])
    expect(p.inserts).toEqual([{ label: '4 L', base_qty: 4000, is_default: false }])
    expect(p.updates).toEqual([])
  })
  it('moves the default', () => {
    const p = planPackages([milk, small], [{ ...milk, isDefault: false }, { ...small, isDefault: true }])
    expect(p.updates).toEqual([
      { id: 'a', label: '2 L', base_qty: 2000, is_default: false },
      { id: 'b', label: '1 L', base_qty: 1000, is_default: true },
    ])
  })
  it('keeps exactly one default', () => {
    const p = planPackages([], [{ label: 'x', qty: 1, isDefault: true }, { label: 'y', qty: 2, isDefault: true }])
    expect(p.inserts.map((i) => i.is_default)).toEqual([true, false])
    expect(planPackages([], [{ label: 'x', qty: 1, isDefault: false }]).inserts[0]?.is_default).toBe(true)
  })
})

describe('purchasedQty', () => {
  it('uses the chosen size, else the default, else 1', () => {
    expect(purchasedQty(2, [milk, small], 'b')).toBe(2000)
    expect(purchasedQty(2, [milk, small])).toBe(4000)
    expect(purchasedQty(3, [])).toBe(3)
  })
})
