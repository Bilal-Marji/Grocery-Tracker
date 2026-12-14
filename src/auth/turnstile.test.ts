import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTokenBox } from './turnstile'

afterEach(() => {
  vi.useRealTimers()
})

describe('createTokenBox', () => {
  it('hands out a token that is already there', async () => {
    const box = createTokenBox()
    box.set('t1')
    await expect(box.next(1000)).resolves.toBe('t1')
  })

  it('hands each token out only once (Supabase accepts it a single time)', async () => {
    vi.useFakeTimers()
    const box = createTokenBox()
    box.set('t1')
    await expect(box.next(1000)).resolves.toBe('t1')
    const second = box.next(1000)
    const result = expect(second).rejects.toThrow(/not a robot/)
    await vi.advanceTimersByTimeAsync(1000)
    await result
  })

  it('waits for the check to finish when there is no token yet', async () => {
    const box = createTokenBox()
    const pending = box.next(1000)
    box.set('t2')
    await expect(pending).resolves.toBe('t2')
  })

  it('gives two tries at once different tokens, in order', async () => {
    const box = createTokenBox()
    const first = box.next(1000)
    const second = box.next(1000)
    box.set('a')
    box.set('b')
    await expect(first).resolves.toBe('a')
    await expect(second).resolves.toBe('b')
  })

  it('does not reuse a token after it is cleared', async () => {
    vi.useFakeTimers()
    const box = createTokenBox()
    box.set('expired')
    box.clear()
    const pending = box.next(1000)
    const result = expect(pending).rejects.toThrow(/not a robot/)
    await vi.advanceTimersByTimeAsync(1000)
    await result
  })

  it('gives up after the timeout, and a late token still serves the next try', async () => {
    vi.useFakeTimers()
    const box = createTokenBox()
    const first = box.next(500)
    const failed = expect(first).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(500)
    await failed
    box.set('late')
    await expect(box.next(500)).resolves.toBe('late')
  })
})
