import { describe, expect, it } from 'vitest'
import { purchasedQty } from './packages'

const milk = { id: 'a', label: '2 L', qty: 2000, isDefault: true }
const small = { id: 'b', label: '1 L', qty: 1000, isDefault: false }

describe('purchasedQty', () => {
  it('uses the chosen size, else the default, else 1', () => {
    expect(purchasedQty(2, [milk, small], 'b')).toBe(2000)
    expect(purchasedQty(2, [milk, small])).toBe(4000)
    expect(purchasedQty(3, [])).toBe(3)
  })
})
