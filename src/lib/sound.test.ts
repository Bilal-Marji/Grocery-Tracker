import { afterEach, describe, expect, it, vi } from 'vitest'
import { SOUNDS, playSound, setSoundsEnabled, soundsEnabled } from './sound'

function fakeStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}

describe('ui sounds', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('are on by default and can be turned off and on', () => {
    vi.stubGlobal('localStorage', fakeStorage())
    expect(soundsEnabled()).toBe(true)
    setSoundsEnabled(false)
    expect(soundsEnabled()).toBe(false)
    setSoundsEnabled(true)
    expect(soundsEnabled()).toBe(true)
  })

  it('stay on when storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(soundsEnabled()).toBe(true)
    expect(() => setSoundsEnabled(false)).not.toThrow()
  })

  it('do nothing without a browser audio engine', () => {
    expect(() => playSound('tap')).not.toThrow()
  })

  it('are short and quiet', () => {
    for (const notes of Object.values(SOUNDS)) {
      for (const note of notes) {
        expect(note.duration).toBeLessThanOrEqual(0.2)
        expect(note.volume).toBeLessThanOrEqual(0.2)
      }
    }
  })
})
