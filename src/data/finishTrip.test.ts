import { describe, expect, it } from 'vitest'
import { finishTripOnce, type TripPurchaseRow } from './finishTrip'

const milk: TripPurchaseRow = { id: 'e1', item_id: 'milk', qty_base: 2000, price_cents: null }

function calls(finishResult: unknown | 'throw', existingIds: string[] = []) {
  return {
    finish: () => (finishResult === 'throw' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ error: finishResult ?? null })),
    existing: (ids: string[]) => Promise.resolve({ data: ids.filter((id) => existingIds.includes(id)).map((id) => ({ id })), error: null }),
  }
}

const finished = { code: '23505', message: 'trip already finished' }

describe('finishTripOnce', () => {
  it('finishes the trip', async () => {
    expect(await finishTripOnce(calls(null), [milk])).toBe('ok')
  })

  it('treats a retry whose first attempt landed as done', async () => {
    expect(await finishTripOnce(calls(finished, ['e1']), [milk])).toBe('ok')
  })

  it('reports a trip someone else finished first', async () => {
    expect(await finishTripOnce(calls(finished, []), [milk])).toBe('finished-elsewhere')
  })

  it('an empty finish of a finished trip is fine', async () => {
    expect(await finishTripOnce(calls(finished), [])).toBe('ok')
  })

  it('passes other errors through', async () => {
    await expect(finishTripOnce(calls('throw'), [milk])).rejects.toThrow(/fetch/)
    await expect(finishTripOnce(calls({ message: 'permission denied' }), [milk])).rejects.toMatchObject({ message: 'permission denied' })
  })
})
