import { describe, expect, it } from 'vitest'
import { deriveList, type ListItem, type ListOverride } from './list'
import type { StockState } from './stock'

const items: ListItem[] = [
  { id: 'milk', name: 'Milk', archived: false },
  { id: 'eggs', name: 'Eggs', archived: false },
  { id: 'bread', name: 'Bread', archived: false },
  { id: 'jam', name: 'Jam', archived: false },
  { id: 'old', name: 'Old thing', archived: true },
]

function state(status: StockState['status']): StockState {
  return { qty: status === 'out' ? 0 : 1, status, flaggedLow: status === 'low', lastChangeAt: '2026-10-18T00:00:00Z' }
}

const stock = new Map<string, StockState>([
  ['milk', state('out')],
  ['eggs', state('low')],
  ['bread', state('ok')],
  ['jam', state('unknown')],
  ['old', state('out')],
])

describe('derived grocery list', () => {
  it('lists what is out, then what is low, and skips archived items', () => {
    expect(deriveList(items, stock, []).map((e) => [e.itemId, e.reason])).toEqual([
      ['milk', 'out'],
      ['eggs', 'low'],
    ])
  })

  it('adds pinned items and never lists an item twice', () => {
    const overrides: ListOverride[] = [
      { itemId: 'jam', action: 'pin', qtyPackages: null },
      { itemId: 'milk', action: 'pin', qtyPackages: null },
    ]
    const list = deriveList(items, stock, overrides)
    expect(list.map((e) => e.itemId)).toEqual(['milk', 'eggs', 'jam'])
    expect(list.find((e) => e.itemId === 'jam')?.reason).toBe('added')
  })

  it('drops dismissed items even when they are out', () => {
    expect(deriveList(items, stock, [{ itemId: 'milk', action: 'dismiss', qtyPackages: null }]).map((e) => e.itemId)).toEqual(['eggs'])
  })

  it('uses an adjusted quantity, otherwise one package', () => {
    const list = deriveList(items, stock, [{ itemId: 'eggs', action: 'adjust', qtyPackages: 2 }])
    expect(list.find((e) => e.itemId === 'eggs')).toMatchObject({ qtyPackages: 2, adjusted: true })
    expect(list.find((e) => e.itemId === 'milk')).toMatchObject({ qtyPackages: 1, adjusted: false })
  })

  it('ignores an adjustment on an item that is not needed', () => {
    expect(deriveList(items, stock, [{ itemId: 'bread', action: 'adjust', qtyPackages: 3 }]).map((e) => e.itemId)).not.toContain('bread')
  })
})
