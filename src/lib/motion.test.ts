import { describe, expect, it } from 'vitest'
import { resolveReducedMotion } from './motion'

describe('resolveReducedMotion', () => {
  it('is off when neither the phone nor the app asks for it', () => {
    expect(resolveReducedMotion(false, null)).toBe(false)
    expect(resolveReducedMotion(false, 'off')).toBe(false)
  })

  it("follows the phone's setting even when the app switch is off", () => {
    expect(resolveReducedMotion(true, null)).toBe(true)
    expect(resolveReducedMotion(true, 'off')).toBe(true)
  })

  it('turns on from the in-app switch alone', () => {
    expect(resolveReducedMotion(false, 'on')).toBe(true)
  })

  it('ignores anything else stored under the key', () => {
    expect(resolveReducedMotion(false, 'true')).toBe(false)
    expect(resolveReducedMotion(false, '')).toBe(false)
  })
})
