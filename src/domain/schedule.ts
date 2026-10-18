// Calendar math for the shopping schedule.
// Dates are plain calendar days ("YYYY-MM-DD") in the household's time zone, so a trip on
// "Sunday" never drifts because of UTC offsets or daylight-saving changes.

export type IsoDate = string

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_PER_DAY = 86_400_000

function toUtcMs(date: IsoDate): number {
  const m = ISO_DATE.exec(date)
  if (!m) throw new Error(`Invalid date: ${date}`)
  const [, y, mo, d] = m
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d))
  if (new Date(ms).toISOString().slice(0, 10) !== date) throw new Error(`Invalid date: ${date}`)
  return ms
}

function fromUtcMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Today's calendar date in the given IANA time zone. */
export function localDateIn(timeZone: string, at: Date = new Date()): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

/** 0 = Sunday ... 6 = Saturday. */
export function dayOfWeek(date: IsoDate): number {
  return new Date(toUtcMs(date)).getUTCDay()
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtcMs(toUtcMs(date) + days * MS_PER_DAY)
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY)
}

/**
 * The next regular shopping day on or after `today`.
 * If today is the shopping day, the trip is today (until it is marked complete; trip
 * completion is handled where trips are tracked).
 */
export function nextShoppingDate(today: IsoDate, shoppingDow: number): IsoDate {
  if (!Number.isInteger(shoppingDow) || shoppingDow < 0 || shoppingDow > 6) {
    throw new Error(`Invalid shopping day: ${shoppingDow}`)
  }
  const offset = (shoppingDow - dayOfWeek(today) + 7) % 7
  return addDays(today, offset)
}

/** Short human label such as "today", "tomorrow" or "in 3 days". */
export function relativeDayLabel(today: IsoDate, target: IsoDate): string {
  const diff = daysBetween(today, target)
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  if (diff === -1) return 'yesterday'
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`
}
