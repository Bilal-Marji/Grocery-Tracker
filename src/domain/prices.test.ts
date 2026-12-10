import { describe, expect, it } from 'vitest'
import { cheapestStore, formatCad, latestByStore, priceLine, unitPriceCents, type PricedPurchase } from './prices'

const NOW = new Date('2026-06-01T12:00:00Z').getTime()
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
const p = (storeId: string | null, qtyBase: number, priceCents: number, d: number): PricedPurchase => ({ itemId: 'milk', qtyBase, priceCents, storeId, occurredAt: daysAgo(d) })
const names: Record<string, string> = { costco: 'Costco', metro: 'Metro' }
const storeName = (id: string | null) => (id ? (names[id] ?? 'Store') : 'Unknown')

describe('prices', () => {
  it('computes unit prices per L, per kg and each', () => {
    expect(unitPriceCents({ qtyBase: 2000, priceCents: 378 }, 'ml')).toBe(189)
    expect(unitPriceCents({ qtyBase: 500, priceCents: 400 }, 'g')).toBe(800)
    expect(unitPriceCents({ qtyBase: 12, priceCents: 600 }, 'count')).toBe(50)
    expect(unitPriceCents({ qtyBase: 0, priceCents: 600 }, 'count')).toBeNull()
  })

  it('formats CAD', () => {
    expect(formatCad(189)).toBe('$1.89')
  })

  it('keeps the latest price per store', () => {
    const latest = latestByStore([p('metro', 1000, 300, 20), p('metro', 1000, 249, 5), p('costco', 4000, 756, 10)], 'ml')
    expect(latest.map((s) => [s.storeId, s.unitCents])).toEqual([
      ['metro', 249],
      ['costco', 189],
    ])
  })

  it('picks the cheapest store within 90 days', () => {
    const list = [p('metro', 1000, 249, 5), p('costco', 4000, 756, 10), p('cheapo', 1000, 100, 120)]
    expect(cheapestStore(list, 'ml', NOW)?.storeId).toBe('costco')
  })

  it('writes a human line', () => {
    const list = [p('metro', 1000, 249, 5), p('costco', 4000, 756, 10)]
    expect(priceLine(list, 'ml', storeName, NOW)).toBe('Cheapest at Costco: $1.89/L (Metro $2.49/L)')
    expect(priceLine([p('metro', 1000, 249, 5)], 'ml', storeName, NOW)).toBe('Last paid at Metro: $2.49/L')
    expect(priceLine([], 'ml', storeName, NOW)).toBeNull()
  })
})
