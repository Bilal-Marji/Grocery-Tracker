import { describe, expect, it, vi } from 'vitest'
import { keepAppUpdated } from './appUpdate'

function fakeServiceWorker(controlled: boolean, update = vi.fn(async () => undefined)) {
  const target = new EventTarget()
  const sw = Object.assign(target, {
    controller: controlled ? ({} as ServiceWorker) : null,
    getRegistration: vi.fn(async () => ({ update })),
  }) as unknown as ServiceWorkerContainer
  return { sw, update }
}

function fakeDocument(visibility: DocumentVisibilityState = 'visible') {
  const doc = Object.assign(new EventTarget(), { visibilityState: visibility })
  const show = (state: DocumentVisibilityState) => {
    doc.visibilityState = state
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return { doc, show }
}

describe('keepAppUpdated', () => {
  it('waits for the app to go to the background before reloading onto a new version', () => {
    const { sw } = fakeServiceWorker(true)
    const { doc, show } = fakeDocument('visible')
    const reload = vi.fn()
    keepAppUpdated({ sw, doc, reload })
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled() // someone may be mid-form
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
    show('visible')
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads straight away when the update lands while the app is in the background', () => {
    const { sw } = fakeServiceWorker(true)
    const reload = vi.fn()
    keepAppUpdated({ sw, doc: fakeDocument('hidden').doc, reload })
    sw.dispatchEvent(new Event('controllerchange'))
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload on the very first install', () => {
    const { sw } = fakeServiceWorker(false)
    const reload = vi.fn()
    keepAppUpdated({ sw, doc: fakeDocument('hidden').doc, reload })
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled()
    // A later deploy replacing that first version does reload.
    sw.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('looks for a new version each time the app comes back to the foreground', async () => {
    const { sw, update } = fakeServiceWorker(true)
    const { doc, show } = fakeDocument('visible')
    keepAppUpdated({ sw, doc, reload: vi.fn() })
    show('hidden')
    show('visible')
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
  })

  it('shrugs off a failed update check (offline)', async () => {
    const update = vi.fn(async () => {
      throw new Error('offline')
    })
    const { sw } = fakeServiceWorker(true, update)
    const { doc, show } = fakeDocument('hidden')
    keepAppUpdated({ sw, doc, reload: vi.fn() })
    show('visible')
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
  })

  it('does nothing without service workers', () => {
    expect(() => keepAppUpdated({ sw: undefined, doc: fakeDocument().doc, reload: vi.fn() })).not.toThrow()
  })
})
