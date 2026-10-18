import { describe, expect, it } from 'vitest'
import { clampBodySize } from './textScale'

describe('bounded text scale', () => {
  it('keeps the iOS default body size', () => {
    expect(clampBodySize(17)).toBe(17)
  })

  it('follows a larger text setting within the bound', () => {
    expect(clampBodySize(19)).toBe(19)
  })

  it('caps accessibility sizes so layouts keep their shape', () => {
    expect(clampBodySize(28)).toBe(21)
    expect(clampBodySize(53)).toBe(21)
  })

  it('never goes below the default', () => {
    expect(clampBodySize(14)).toBe(17)
  })

  it('falls back to the default for unreadable values', () => {
    expect(clampBodySize(Number.NaN)).toBe(17)
    expect(clampBodySize(0)).toBe(17)
  })
})
