import { describe, expect, it } from 'vitest'
import { enqueue, flush, list, remove, type OutboxRow, type OutboxStorage } from './outbox'

function memStorage(): OutboxStorage {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }
}

const row = (id: string): OutboxRow => ({ id, household_id: 'h1', item_id: 'i1', type: 'used_up', occurred_at: '2026-01-01T00:00:00Z' })

function fakeClient(results: (unknown | 'throw')[]) {
  const calls: { row: OutboxRow; opts: unknown }[] = []
  return {
    calls,
    from: () => ({
      upsert: (r: OutboxRow, opts: { onConflict: string; ignoreDuplicates: boolean }) => {
        calls.push({ row: r, opts })
        const next = results.shift()
        if (next === 'throw') return Promise.reject(new TypeError('Failed to fetch'))
        return Promise.resolve({ error: next ?? null })
      },
    }),
  }
}

describe('outbox', () => {
  it('enqueues, lists and removes per household', () => {
    const s = memStorage()
    enqueue(s, 'h1', row('a'))
    enqueue(s, 'h1', row('b'))
    enqueue(s, 'h2', row('c'))
    expect(list(s, 'h1').map((e) => e.row.id)).toEqual(['a', 'b'])
    remove(s, 'h1', 'a')
    expect(list(s, 'h1').map((e) => e.row.id)).toEqual(['b'])
    expect(list(s, 'h2')).toHaveLength(1)
  })

  it('does not duplicate the same id', () => {
    const s = memStorage()
    enqueue(s, 'h1', row('a'))
    enqueue(s, 'h1', row('a'))
    expect(list(s, 'h1')).toHaveLength(1)
  })

  it('flushes with upsert ignoreDuplicates and empties the queue', async () => {
    const s = memStorage()
    enqueue(s, 'h1', row('a'))
    enqueue(s, 'h1', row('b'))
    const c = fakeClient([null, null])
    const res = await flush(c, s, 'h1')
    expect(res).toEqual({ sent: 2, dropped: [], offline: false })
    expect(c.calls[0]?.opts).toEqual({ onConflict: 'id', ignoreDuplicates: true })
    expect(list(s, 'h1')).toEqual([])
  })

  it('keeps rows on network errors and stops', async () => {
    const s = memStorage()
    enqueue(s, 'h1', row('a'))
    enqueue(s, 'h1', row('b'))
    const res = await flush(fakeClient(['throw']), s, 'h1')
    expect(res.offline).toBe(true)
    expect(list(s, 'h1').map((e) => e.row.id)).toEqual(['a', 'b'])
    const res2 = await flush(fakeClient([{ message: 'Failed to fetch', code: '' }]), s, 'h1')
    expect(res2.offline).toBe(true)
    expect(list(s, 'h1')).toHaveLength(2)
  })

  it('drops permanent Postgres errors and continues', async () => {
    const s = memStorage()
    enqueue(s, 'h1', row('a'))
    enqueue(s, 'h1', row('b'))
    const res = await flush(fakeClient([{ code: '42501', message: 'rls' }, null]), s, 'h1')
    expect(res.sent).toBe(1)
    expect(res.dropped.map((d) => d.row.id)).toEqual(['a'])
    expect(list(s, 'h1')).toEqual([])
  })
})
