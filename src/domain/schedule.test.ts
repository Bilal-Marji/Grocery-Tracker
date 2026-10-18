import { describe, expect, it } from 'vitest'
import { addDays, dayOfWeek, daysBetween, localDateIn, nextShoppingDate, relativeDayLabel } from './schedule'

describe('schedule', () => {
  it('knows the weekday of a calendar date', () => {
    expect(dayOfWeek('2026-10-18')).toBe(0) // Sunday
    expect(dayOfWeek('2026-10-21')).toBe(3) // Wednesday
  })

  it('finds the next Sunday from midweek', () => {
    expect(nextShoppingDate('2026-10-21', 0)).toBe('2026-10-25')
  })

  it('treats the shopping day itself as today', () => {
    expect(nextShoppingDate('2026-10-18', 0)).toBe('2026-10-18')
  })

  it('follows a changed shopping day', () => {
    expect(nextShoppingDate('2026-10-18', 6)).toBe('2026-10-24') // Saturday
    expect(nextShoppingDate('2026-10-18', 1)).toBe('2026-10-19') // Monday
  })

  it('crosses month and year boundaries', () => {
    expect(nextShoppingDate('2026-12-29', 0)).toBe('2027-01-03')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('is unaffected by daylight-saving changes', () => {
    // US DST ends on 2026-11-01.
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2)
    expect(nextShoppingDate('2026-10-27', 0)).toBe('2026-11-01')
  })

  it('uses the household time zone for "today"', () => {
    const lateSaturdayInToronto = new Date('2026-10-25T02:30:00Z') // 22:30 Saturday in Toronto
    expect(localDateIn('America/Toronto', lateSaturdayInToronto)).toBe('2026-10-24')
    expect(localDateIn('UTC', lateSaturdayInToronto)).toBe('2026-10-25')
  })

  it('rejects invalid input', () => {
    expect(() => nextShoppingDate('2026-10-18', 7)).toThrow()
    expect(() => dayOfWeek('2026-02-30')).toThrow()
    expect(() => dayOfWeek('18/10/2026')).toThrow()
  })

  it('labels relative days', () => {
    expect(relativeDayLabel('2026-10-18', '2026-10-18')).toBe('today')
    expect(relativeDayLabel('2026-10-18', '2026-10-19')).toBe('tomorrow')
    expect(relativeDayLabel('2026-10-18', '2026-10-25')).toBe('in 7 days')
  })
})
