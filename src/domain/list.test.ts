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

describe('derived grocery list with predictions', () => {
  const base = { rate: 1, rateSource: 'learned' as const, observations: 3, usageChanged: null, estimate: 1, isEstimate: true, daysSinceUpdate: 1, daysLeft: 1, runOutDate: null, confidence: 'medium' as const, pLastsToTrip: 0.5, closeCall: false, plentyQty: 1, plenty: false, cappedForShelfLife: false }
  const forecasts = new Map([
    ['milk', { ...base, status: 'low' as const, advice: 'buy_soon' as const, packages: 2, reason: 'Likely runs out Thursday, before the trip' }],
    ['bread', { ...base, status: 'ok' as const, advice: 'trip' as const, packages: 1, reason: "Won't last past Sunday" }],
    ['jam', { ...base, status: 'ok' as const, advice: 'check' as const, packages: 1, reason: 'Could go either way' }],
    ['eggs', { ...base, status: 'low' as const, advice: 'trip' as const, packages: 1, reason: 'Running low' }],
  ])

  it('orders buy soon first, then logged, then predicted, with suggested amounts and reasons', () => {
    const list = deriveList(items, stock, [], forecasts)
    expect(list.map((e) => [e.itemId, e.reason])).toEqual([
      ['milk', 'soon'],
      ['eggs', 'low'],
      ['bread', 'predicted'],
    ])
    expect(list[0]).toMatchObject({ qtyPackages: 2, why: 'Likely runs out Thursday, before the trip' })
  })

  it('keeps "check" items off the list (they are asked about, not bought)', () => {
    expect(deriveList(items, stock, [], forecasts).map((e) => e.itemId)).not.toContain('jam')
  })

  it('lets a hand-set amount win over the suggestion', () => {
    const list = deriveList(items, stock, [{ itemId: 'milk', action: 'adjust', qtyPackages: 1 }], forecasts)
    expect(list[0]).toMatchObject({ itemId: 'milk', qtyPackages: 1, adjusted: true })
  })

  it('suggests at least one whole package when the forecast amount is NaN, zero or fractional', () => {
    for (const [packages, expected] of [[Number.NaN, 1], [0, 1], [-2, 1], [1.4, 2]] as const) {
      const bad = new Map([['milk', { ...forecasts.get('milk')!, packages }]])
      const entry = deriveList(items, stock, [], bad).find((e) => e.itemId === 'milk')
      expect(entry?.qtyPackages).toBe(expected)
    }
  })
})
