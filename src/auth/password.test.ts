import { describe, expect, it } from 'vitest'
import { MIN_PASSWORD, passwordProblem } from './password'

describe('passwordProblem', () => {
  it('accepts letters and numbers at the minimum length', () => {
    expect(MIN_PASSWORD).toBe(8)
    expect(passwordProblem('apple123')).toBeNull()
    expect(passwordProblem('Kq7m-Xp2L-w9zR')).toBeNull()
    expect(passwordProblem('bezqyk-7mofka-xudGoq')).toBeNull()
  })

  it('refuses a short password', () => {
    expect(passwordProblem('apple12')).toMatch(/at least 8/)
  })

  it('refuses letters only or numbers only', () => {
    expect(passwordProblem('applepie')).toMatch(/letters and numbers/)
    expect(passwordProblem('12345678')).toMatch(/letters and numbers/)
  })
})
