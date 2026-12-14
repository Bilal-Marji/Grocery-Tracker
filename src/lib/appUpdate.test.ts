import { describe, expect, it, vi } from 'vitest'
import { keepAppUpdated } from './appUpdate'

function fakeServiceWorker(controlled: boolean) {
  const target = new EventTarget()
  const update = vi.fn(async () => undefined)
  const sw = Object.assign(target, {
    controller: controlled ? ({} as ServiceWorker) : null,
    getRegistration: vi.fn(async () => ({ update })),
  }) as unknown as ServiceWorkerContainer
  return { sw, update }
}

function fakeDocument() {
  const target = new EventTarget()
  const doc = Object.assign(target, { visibilityState: 'visible' as DocumentVisibilityState })
  return doc
}

describe('keepAppUpdated', () => {
  it('reloads once when a new version takes over from an old one', () => {
    const { sw } = fakeServiceWorker(true)
    const reload = vi.fn()
    keepAppUpdated({ sw, doc: fakeDocument(), reload })
    sw.dispatchEvent(new Event('controllerchange'))
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload on the very first install', () => {
    const { sw } = fakeServiceWorker(false)
    const reload = vi.fn()
    keepAppUpdated({ sw, doc: fakeDocument(), reload })
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled()
    // A later deploy replacing that first version does reload.
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('looks for a new version when the app comes back to the foreground', async () => {
    const { sw, update } = fakeServiceWorker(true)
    const doc = fakeDocument()
    keepAppUpdated({ sw, doc, reload: vi.fn() })
    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
  })

  it('does nothing without service workers', () => {
    expect(() => keepAppUpdated({ sw: undefined, doc: fakeDocument(), reload: vi.fn() })).not.toThrow()
  })
})
