import { describe, expect, it } from 'vitest'
import { checkThese, forecastItem, normalCdf, normalQuantile, observations, type ForecastContext, type ForecastItem } from './forecast'
import { deriveList } from './list'
import type { EventType, InventoryEvent } from './stock'

const DAY = 86_400_000
const NOW = Date.parse('2026-10-21T18:00:00Z') // a Wednesday evening
const ctx: ForecastContext = { nowMs: NOW, today: '2026-10-21', nextTrip: '2026-10-25', cycleDays: 7 }

const milk: ForecastItem = {
  id: 'milk',
  minOnHand: 0,
  lowLine: 0,
  packageQty: 2000,
  priorDaysPerPackage: 3,
  trackingMode: 'estimated',
  importance: 'essential',
  perishable: true,
  shelfLifeDays: 10,
}

let seq = 0
/** An event `daysAgo` days before NOW. */
function ev(type: EventType, qtyBase: number | null, daysAgo: number, extra: Partial<InventoryEvent> = {}): InventoryEvent {
  seq += 1
  const at = new Date(NOW - daysAgo * DAY).toISOString()
  return { id: `e${seq}`, itemId: 'milk', type, qtyBase, occurredAt: at, recordedAt: at, memberId: 'u1', voidsEventId: null, ...extra }
}

/** Weekly pattern: buy `packs` on day 0, run out after `lastsDays`, for `weeks` weeks ending before NOW. */
function weeklyHistory(weeks: number, lastsDays: number, packs = 1): InventoryEvent[] {
  const events: InventoryEvent[] = []
  for (let w = weeks; w >= 1; w--) {
    const start = w * 7 + 1
    events.push(ev('count', 0, start + 0.01), ev('purchase', 2000 * packs, start), ev('empty', null, start - lastsDays))
  }
  return events
}

describe('statistics helpers', () => {
  it('has a sane normal distribution', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6)
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3)
    expect(normalQuantile(0.9)).toBeCloseTo(1.2816, 2)
  })
})

describe('day one (no history)', () => {
  it('uses the starting guess and says it is a guess', () => {
    const f = forecastItem(milk, [ev('count', 2000, 0)], ctx)
    expect(f.rate).toBeCloseTo(2000 / 3, 0)
    expect(f.rateSource).toBe('guess')
    expect(f.confidence).toBe('low')
  })

  it('asks a human when nobody has said how much there is', () => {
    expect(forecastItem(milk, [], ctx).advice).toBe('check')
  })
})

describe('learning the rate', () => {
  it('moves from the guess toward what the household actually does', () => {
    // Really lasts 2 days, guess was 3.
    const f = forecastItem(milk, weeklyHistory(4, 2), ctx)
    expect(f.rateSource).toBe('learned')
    expect(f.rate / 2000).toBeGreaterThan(0.42)
    expect(f.rate / 2000).toBeLessThan(0.5)
  })

  it('does not count days spent with none in the house as usage time', () => {
    // Out for 3 days before restocking, then the carton lasted 2 days.
    const events = [ev('empty', null, 6), ev('purchase', 2000, 3), ev('empty', null, 1)]
    const f = forecastItem({ ...milk, priorDaysPerPackage: 2 }, events, ctx)
    expect(f.rate / 2000).toBeCloseTo(0.5, 1)
  })

  it('learns from "this lasted N days" reports', () => {
    const slow = forecastItem(milk, [ev('lasted', 2000, 2, { durationDays: 8 }), ev('lasted', 2000, 10, { durationDays: 8 })], ctx)
    expect(slow.rate).toBeLessThan(2000 / 3)
  })

  it('notices a sudden jump in usage and adapts faster', () => {
    const steady = weeklyHistory(6, 4).filter((e) => Date.parse(e.occurredAt) < NOW - 15 * DAY)
    const recent = [ev('count', 2000, 14), ev('empty', null, 13), ev('count', 2000, 7), ev('empty', null, 6.2)]
    const f = forecastItem(milk, [...steady, ...recent], ctx)
    expect(f.usageChanged).toBe('up')
    expect(f.reason).toContain('using more lately')
  })
})

describe('estimates between updates', () => {
  it('counts down from the last update at the learned rate and says so', () => {
    const f = forecastItem(milk, [ev('count', 2000, 1.5)], ctx)
    expect(f.estimate).toBeCloseTo(1000, -1)
    expect(f.isEstimate).toBe(true)
  })

  it('never claims "all gone" on its own; only people can say that', () => {
    const f = forecastItem(milk, [ev('count', 2000, 10)], ctx)
    expect(f.estimate).toBe(0)
    expect(f.status).toBe('low')
    expect(f.reason).toMatch(/probably out|before the trip|Running low/i)
  })

  it('remembers what was used before a purchase', () => {
    // 2 L counted 4 days ago, 2 L bought 2 days ago, at about 667 mL a day: roughly 1.3 L left, not 2.7 L.
    const f = forecastItem(milk, [ev('count', 2000, 4), ev('purchase', 2000, 2)], ctx)
    expect(f.estimate).toBeGreaterThan(1200)
    expect(f.estimate).toBeLessThan(1450)
    expect(f.isEstimate).toBe(true)
  })

  it('starts fresh from a purchase when the old stock was surely gone', () => {
    const f = forecastItem(milk, [ev('count', 2000, 20), ev('purchase', 2000, 0.01)], ctx)
    expect(f.estimate).toBeGreaterThan(1980)
    expect(f.isEstimate).toBe(false)
  })

  it('counts a logged "used" as at least what the rate says went', () => {
    // A small "used" doesn't slow the countdown...
    const small = forecastItem(milk, [ev('count', 2000, 1.5), ev('use', 100, 1)], ctx)
    expect(small.estimate).toBeCloseTo(2000 - small.rate * 1.5, -1)
    // ...and a big one counts in full.
    const big = forecastItem(milk, [ev('count', 2000, 1), ev('use', 1500, 0.5)], ctx)
    expect(big.estimate).toBeCloseTo(2000 - 1500 - big.rate * 0.5, -1)
  })

  it('takes a discard on top of normal use', () => {
    const f = forecastItem(milk, [ev('count', 2000, 1), ev('discard', 500, 0.5)], ctx)
    expect(f.estimate).toBeCloseTo(2000 - f.rate - 500, -1)
  })

  it('treats a logged "all gone" as out', () => {
    expect(forecastItem(milk, [ev('count', 2000, 3), ev('empty', null, 0.1)], ctx).status).toBe('out')
  })
})

describe('advice', () => {
  const learnedFast = weeklyHistory(5, 2) // the household finishes a carton every 2 days

  it('says "buy soon" when it will run out well before the trip', () => {
    const f = forecastItem(milk, [...learnedFast, ev('purchase', 2000, 0.05)], ctx)
    expect(f.advice).toBe('buy_soon')
    expect(f.reason).toMatch(/runs out/i)
  })

  it('puts an all-gone essential under "buy soon" when the trip is days away', () => {
    expect(forecastItem(milk, [ev('count', 2000, 3), ev('empty', null, 0.1)], ctx).advice).toBe('buy_soon')
  })

  it('waits for the trip for a normal item that is all gone', () => {
    const f = forecastItem({ ...milk, importance: 'normal' }, [ev('count', 2000, 3), ev('empty', null, 0.1)], ctx)
    expect(f.advice).toBe('trip')
  })

  it('does not buy what will clearly last', () => {
    const rice: ForecastItem = { ...milk, id: 'milk', packageQty: 2000, priorDaysPerPackage: 40, importance: 'normal', perishable: false, shelfLifeDays: null }
    const f = forecastItem(rice, [ev('count', 4000, 0.1)], ctx)
    expect(f.advice).toBe('none')
    expect(f.reason).toMatch(/Should last|Plenty/)
  })

  it('says how many more weeks in plain words, one week or several', () => {
    const slow: ForecastItem = { ...milk, packageQty: 2000, importance: 'normal', perishable: false, shelfLifeDays: null }
    // A fresh count of one pack: it runs out after about `daysPerPack` days.
    const reason = (daysPerPack: number) => forecastItem({ ...slow, priorDaysPerPackage: daysPerPack }, [ev('count', 2000, 0.1)], ctx).reason
    expect(reason(70)).toBe('Should last about 10 more weeks')
    expect(reason(30)).toBe('Should last about 4 more weeks')
    // Trip three weeks out, about 10 days left: one week, not "1 weeks".
    const far = { ...ctx, nextTrip: '2026-11-14' }
    expect(forecastItem({ ...slow, priorDaysPerPackage: 11 }, [ev('count', 2000, 0.1)], far).reason).toBe('Likely runs out in about 1 week, before the trip')
  })

  it('suggests enough packs for the next cycle but never more than will be used before spoiling', () => {
    const f = forecastItem({ ...milk, shelfLifeDays: 4 }, [...learnedFast, ev('empty', null, 0.1)], ctx)
    expect(f.packages).toBeGreaterThanOrEqual(1)
    expect(f.packages).toBeLessThanOrEqual(2) // 4 days at about a carton per 2 days
    expect(f.cappedForShelfLife).toBe(true)
    expect(f.reason).toContain("won't spoil")
  })
})

describe('check these', () => {
  it('lists only uncertain items not already on the list, essentials first, at most 5', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({ id, importance: (i === 6 ? 'essential' : 'normal') as 'essential' | 'normal', archived: false }))
    const forecasts = new Map(items.map((i) => [i.id, forecastItem({ ...milk, id: i.id }, [], ctx)]))
    const picked = checkThese(items, forecasts, new Set(['a']))
    expect(picked).toHaveLength(5)
    expect(picked[0]).toBe('g')
    expect(picked).not.toContain('a')
  })
})

describe('close calls', () => {
  // A slow item on its starting guess (a 1 kg bag lasting about two weeks), counted full two days ago.
  // At the best guess it won't last the trip plus a week, but a slower rate would say it does.
  const rice: ForecastItem = { ...milk, id: 'rice', packageQty: 1000, priorDaysPerPackage: 14, importance: 'normal', perishable: false, shelfLifeDays: null }
  const counted = (daysAgo: number) => [{ ...ev('count', 1000, daysAgo), itemId: 'rice' }]
  const riceItem = { id: 'rice', name: 'Rice', archived: false }

  it('keeps an item the best guess says to buy on the list, marked as a close call', () => {
    const f = forecastItem(rice, counted(2), ctx)
    expect(f.confidence).toBe('low')
    expect(f.advice).toBe('trip')
    expect(f.closeCall).toBe(true)
    expect(f.reason).toContain('close call')
    const list = deriveList([riceItem], new Map(), [], new Map([['rice', f]]))
    expect(list).toMatchObject([{ itemId: 'rice', reason: 'predicted' }])
  })

  it('is not a close call when it needs buying either way (only how soon is in doubt)', () => {
    // An essential on a 3-day guess holding 2 packs counted 3 days ago: this trip or sooner, never "skip it".
    const f = forecastItem({ ...rice, priorDaysPerPackage: 3, importance: 'essential' }, [{ ...ev('count', 2000, 3), itemId: 'rice' }], ctx)
    expect(['trip', 'buy_soon']).toContain(f.advice)
    expect(f.closeCall).toBe(false)
    expect(f.reason).not.toContain('close call')
  })

  it('asks about items that are off the list before close calls that are already on it', () => {
    // Five essential close calls (on the list) and one normal item the app isn't sure about (off it).
    const closeCalls = ['cc0', 'cc1', 'cc2', 'cc3', 'cc4']
    const forecasts = new Map<string, ReturnType<typeof forecastItem>>(
      closeCalls.map((id) => [id, forecastItem({ ...rice, id, importance: 'essential' }, [{ ...ev('count', 1000, 2), itemId: id }], ctx)]),
    )
    forecasts.set('unsure', forecastItem({ ...rice, id: 'unsure', priorDaysPerPackage: 21 }, [{ ...ev('count', 1000, 2), itemId: 'unsure' }], ctx))
    expect(closeCalls.every((id) => forecasts.get(id)?.closeCall)).toBe(true)
    expect(forecasts.get('unsure')?.advice).toBe('check')
    const items = [...closeCalls.map((id) => ({ id, importance: 'essential' as const, archived: false })), { id: 'unsure', importance: 'normal' as const, archived: false }]
    const picked = checkThese(items, forecasts, new Set(closeCalls))
    expect(picked[0]).toBe('unsure')
    expect(picked).toHaveLength(5)
  })

  it('asks about a close call while it is on the list, not after someone removed it', () => {
    const forecasts = new Map([['rice', forecastItem(rice, counted(2), ctx)]])
    const items = [{ id: 'rice', importance: 'normal' as const, archived: false }]
    expect(checkThese(items, forecasts, new Set(['rice']))).toEqual(['rice'])
    expect(checkThese(items, forecasts, new Set())).toEqual([])
  })

  it('still just asks (off the list) when the best guess says it will last', () => {
    const f = forecastItem({ ...rice, priorDaysPerPackage: 21 }, counted(2), ctx)
    expect(f.advice).toBe('check')
    expect(f.closeCall).toBe(false)
    expect(deriveList([riceItem], new Map(), [], new Map([['rice', f]]))).toEqual([])
  })

  it('does not ask about an item that was just counted', () => {
    expect(forecastItem(rice, counted(1), ctx).closeCall).toBe(false)
  })
})

describe('simulated household', () => {
  it('learns a household that uses 0.4 cartons a day within about 15% after six weeks', () => {
    // Truth: 0.4 cartons/day (one every 2.5 days). Guess was a carton per 4 days.
    // Each Sunday they count what's left and buy 3 cartons; "all gone" is logged on time.
    const truth = 0.4
    const events: InventoryEvent[] = []
    let qty = 0
    for (let day = -42; day < 0; day++) {
      const t = (d: number) => new Date(NOW + d * DAY).toISOString()
      if ((day + 42) % 7 === 0) {
        events.push(mk('count', qty * 2000, t(day)), mk('purchase', 3 * 2000, t(day + 0.01)))
        qty += 3
      }
      const before = qty
      qty = Math.max(0, qty - truth)
      if (before > 0 && qty === 0) events.push(mk('empty', null, t(day + before / truth)))
    }
    const f = forecastItem({ ...milk, priorDaysPerPackage: 4 }, events, ctx)
    expect(Math.abs(f.rate / 2000 - truth) / truth).toBeLessThan(0.15)
    expect(f.confidence).not.toBe('low')
  })
})

function mk(type: EventType, qtyBase: number | null, at: string): InventoryEvent {
  seq += 1
  return { id: `s${seq}`, itemId: 'milk', type, qtyBase, occurredAt: at, recordedAt: at, memberId: 'u1', voidsEventId: null }
}

describe('day-one shopping list (one pack of each, shopping today)', () => {
  const sunday: ForecastContext = { nowMs: Date.parse('2026-10-25T09:00:00Z'), today: '2026-10-25', nextTrip: '2026-10-25', cycleDays: 7 }
  const fresh = (id: string, qty: number) => [{ id: `${id}-c`, itemId: id, type: 'count' as const, qtyBase: qty, occurredAt: '2026-10-25T08:00:00Z', recordedAt: '2026-10-25T08:00:00Z', memberId: 'u1', voidsEventId: null }]

  it('buys what clearly runs out this week', () => {
    expect(forecastItem({ ...milk, id: 'm' }, fresh('m', 2000), sunday).advice).toBe('trip')
  })

  it('does not buy what one pack clearly covers', () => {
    const butter: ForecastItem = { ...milk, id: 'b', packageQty: 454, priorDaysPerPackage: 14, importance: 'normal', shelfLifeDays: 60, lowLine: 227 }
    expect(forecastItem(butter, fresh('b', 454), sunday).advice).toBe('none')
  })
})

describe('running low triggers', () => {
  const eggs: ForecastItem = { ...milk, id: 'milk', packageQty: 12, priorDaysPerPackage: 6, trackingMode: 'counted', importance: 'normal', lowLine: 6, shelfLifeDays: 28 }

  it('turns low when someone lowers the count to the line', () => {
    expect(forecastItem(eggs, [ev('count', 12, 0.01)], ctx).status).toBe('ok')
    expect(forecastItem(eggs, [ev('count', 12, 0.02), ev('count', 6, 0.01)], ctx).status).toBe('low')
  })

  it('turns low when "used one" takes it to the line', () => {
    const used = [ev('count', 8, 0.05), ev('use', 1, 0.04), ev('use', 1, 0.03)]
    expect(forecastItem(eggs, used, ctx).status).toBe('low')
  })

  it('turns low on its own when the forecast says it runs out within two days', () => {
    // Above the line (2 L > 1 L) but this household finishes a carton in about a day.
    const f = forecastItem({ ...milk, lowLine: 1000, priorDaysPerPackage: 1 }, [ev('count', 2000, 0.01)], ctx)
    expect(f.status).toBe('low')
    expect(f.reason).toMatch(/Running low|runs out/i)
  })
})

describe('bad quantities', () => {
  it('keeps the estimate and suggestion finite when a count is NaN or negative', () => {
    for (const bad of [Number.NaN, -500]) {
      const f = forecastItem(milk, [...weeklyHistory(4, 5), ev('count', bad, 1)], ctx)
      expect(Number.isFinite(f.rate)).toBe(true)
      expect(f.estimate === null || (Number.isFinite(f.estimate) && f.estimate >= 0)).toBe(true)
      expect(Number.isFinite(f.packages)).toBe(true)
    }
  })
})

describe('"plenty" from the quick check', () => {
  // A slow item on its starting guess (a 1 kg bag lasting about two weeks), counted full two days ago:
  // the app isn't sure, so it asks.
  const rice: ForecastItem = { ...milk, packageQty: 1000, priorDaysPerPackage: 14, importance: 'normal', perishable: false, shelfLifeDays: null }
  const counted = [ev('count', 1000, 2)]
  const at = (daysLater: number): ForecastContext => ({ ...ctx, nowMs: NOW + daysLater * DAY })

  it('takes the item off the list and stops asking, with no exact count invented', () => {
    const before = forecastItem(rice, counted, ctx)
    expect(['check', 'trip']).toContain(before.advice)
    const after = forecastItem(rice, [...counted, ev('plenty', before.plentyQty, 0)], ctx)
    expect(after.advice).toBe('none')
    expect(after.isEstimate).toBe(true)
    expect(after.estimate).toBeCloseTo(before.plentyQty, 0)
    expect(checkThese([{ id: 'milk', importance: 'normal', archived: false }], new Map([['milk', after]]), new Set())).toEqual([])
  })

  it('stays off the list later that day, and is not asked about again within the week', () => {
    const before = forecastItem(rice, counted, ctx)
    const events = [...counted, ev('plenty', before.plentyQty, 0)]
    expect(forecastItem(rice, events, at(0.25)).advice).toBe('none')
    expect(forecastItem(rice, events, at(3)).advice).not.toBe('check')
  })

  it('shows "Plenty" until the next count, purchase or all gone, or until it runs low', () => {
    const said = ev('plenty', forecastItem(rice, counted, ctx).plentyQty, 0)
    expect(forecastItem(rice, [...counted, said], ctx).plenty).toBe(true)
    // Three days on (Saturday), with the trip still ahead: still plenty.
    expect(forecastItem(rice, [...counted, said], { ...ctx, nowMs: NOW + 3 * DAY, today: '2026-10-24' }).plenty).toBe(true)
    expect(forecastItem(rice, [...counted, said, ev('purchase', 1000, -1)], at(2)).plenty).toBe(false)
    expect(forecastItem(rice, [...counted, said, ev('count', 2000, -1)], at(2)).plenty).toBe(false)
    expect(forecastItem(rice, [...counted, said], at(40)).plenty).toBe(false) // long since used up
    expect(forecastItem(rice, counted, ctx).plenty).toBe(false)
  })

  it('stops saying "Plenty" once the trip it covered has passed and it needs buying again', () => {
    const said = ev('plenty', forecastItem(rice, counted, ctx).plentyQty, 0)
    // Five days on: past Sunday's trip, with the next one a week later.
    const nextWeek: ForecastContext = { nowMs: NOW + 5 * DAY, today: '2026-10-26', nextTrip: '2026-11-01', cycleDays: 7 }
    const f = forecastItem(rice, [...counted, said], nextWeek)
    expect(['trip', 'buy_soon']).toContain(f.advice)
    expect(f.plenty).toBe(false)
  })

  it('never lowers an amount that is already higher', () => {
    const f = forecastItem(rice, [ev('count', 5000, 1), ev('plenty', 1000, 0)], ctx)
    expect(f.estimate).toBeGreaterThan(4500)
  })

  it('is never learned from as a count', () => {
    // Count a bag, say "plenty" (at least 1 bag) five days later, count half a bag five days after that.
    // As a count, "plenty" would add a made-up interval; as a minimum it adds nothing.
    const asMinimum = observations(rice, [ev('count', 1000, 10), ev('plenty', 1000, 5), ev('count', 500, 0)], NOW)
    const without = observations(rice, [ev('count', 1000, 10), ev('count', 500, 0)], NOW)
    expect(asMinimum).toEqual(without)
  })

  it('throws away a stretch it contradicts instead of learning from it', () => {
    // Counted 1 bag, then "plenty" says at least 3 bags with nothing bought: the count was off.
    // Learning "half a bag in 10 days" from that count would make the app think rice lasts too long.
    const obs = observations(rice, [ev('count', 1000, 10), ev('plenty', 3000, 5), ev('count', 500, 0)], NOW)
    expect(obs).toEqual([])
  })
})
