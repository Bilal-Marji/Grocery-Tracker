// Predictions: how fast each item gets used, how much is probably left, whether it lasts until the
// next trip, and how much to buy. Deterministic statistics, no machine learning:
//
//  * Rate: Gamma-Poisson shrinkage. The household's starting guess ("one pack lasts N days") counts
//    as about one and a half packages of evidence; every observed interval (count to count, count
//    to "all gone", "lasted N days" reports) adds real evidence, recent weeks weighted more
//    (35-day half-life, 7 days when usage clearly changed).
//  * Estimate: the logged amounts walked forward, using up the rate between every change (purchases
//    included), so usage before a purchase is never forgotten.
//  * Decisions: probabilities from the rate's uncertainty, a service level per item (essentials are
//    kept more reliably), and a shelf-life cap so perishables are never overbought.
import { activeEvents, foldStock, type InventoryEvent, type StockStatus } from './stock'
import { addDays, dayOfWeek, WEEKDAY_NAMES, type IsoDate } from './schedule'
import type { Importance, TrackingMode } from './staples'

export type Confidence = 'low' | 'medium' | 'high'
export type Advice = 'buy_soon' | 'trip' | 'check' | 'none'

export interface ForecastItem {
  id: string
  minOnHand: number
  lowLine: number
  /** Base units in one package. */
  packageQty: number
  /** Starting guess: days one package lasts this household. */
  priorDaysPerPackage: number
  trackingMode: TrackingMode
  importance: Importance
  perishable: boolean
  shelfLifeDays: number | null
}

export interface ForecastContext {
  nowMs: number
  today: IsoDate
  /** Date of the next shopping trip (on or after today). */
  nextTrip: IsoDate
  /** Days the following cycle lasts (next trip to the one after). */
  cycleDays: number
}

export interface Forecast {
  /** Base units per day. */
  rate: number
  rateSource: 'guess' | 'learned'
  /** How many observed intervals informed the rate. */
  observations: number
  usageChanged: 'up' | 'down' | null
  /** Base units probably on hand now; null when nobody has said anything yet. */
  estimate: number | null
  /** True when the amount includes the app's guess of use since the last update. */
  isEstimate: boolean
  daysSinceUpdate: number | null
  daysLeft: number | null
  runOutDate: IsoDate | null
  status: StockStatus
  confidence: Confidence
  /** Chance it lasts until the next trip. */
  pLastsToTrip: number | null
  advice: Advice
  /** The best guess says buy it this trip, but thin evidence could flip that: it stays on the list and is asked about. */
  closeCall: boolean
  /** Base units on hand that count as "plenty": enough until after the next trip, at the best guess. */
  plentyQty: number
  /** Someone said "plenty" and nothing exact was logged since: show "Plenty", not the minimum as a number. */
  plenty: boolean
  /** Packages to buy when advice is buy_soon or trip. */
  packages: number
  /** The pack count was held back so it won't spoil. */
  cappedForShelfLife: boolean
  /** One plain sentence explaining the advice. */
  reason: string
}

const DAY = 86_400_000
// The starting guess counts as about one and a half packages of evidence.
const PRIOR_PACKS = 1.5
const HALF_LIFE = 35
const FAST_HALF_LIFE = 7

/** Predicted to run out within this many days counts as running low. */
export const LOW_DAYS = 2

const SERVICE: Record<Importance, number> = { essential: 0.92, normal: 0.8, optional: 0.65 }

// ---------------------------------------------------------------------------------------------
// Statistics helpers

/** Standard normal CDF (Abramowitz-Stegun 7.1.26, error < 1.5e-7). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2))
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2)
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2
}

/** Inverse of normalCdf for the service levels we use (bisection; fine for 0.5-0.99). */
export function normalQuantile(p: number): number {
  let lo = -4
  let hi = 4
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2
    if (normalCdf(mid) < p) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// ---------------------------------------------------------------------------------------------
// Learning the rate

interface Observation {
  /** Packages used. */
  used: number
  days: number
  endMs: number
  weight: number
}

function chronological(a: InventoryEvent, b: InventoryEvent): number {
  return a.occurredAt.localeCompare(b.occurredAt) || a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id)
}

/** Intervals where we know how much was used over how long. */
export function observations(item: ForecastItem, events: InventoryEvent[], nowMs: number): Observation[] {
  const pack = item.packageQty > 0 ? item.packageQty : 1
  const obs: Observation[] = []
  let anchor: { qty: number; ms: number } | null = null
  let added = 0
  let removed = 0
  let usesSince = 0

  const close = (qty: number, ms: number, weight: number) => {
    if (!anchor) return
    // Nothing in the house means nothing could be used: not evidence of slow usage.
    if (anchor.qty + added - removed <= 0) return
    const days = (ms - anchor.ms) / DAY
    const used = anchor.qty + added - removed - qty
    if (days >= 0.5 && used >= 0) obs.push({ used: used / pack, days, endMs: ms, weight })
  }

  for (const e of activeEvents(events).sort(chronological)) {
    const ms = Date.parse(e.occurredAt)
    const q = e.qtyBase ?? 0
    switch (e.type) {
      case 'count':
        close(q, ms, 1)
        anchor = { qty: q, ms }
        added = removed = usesSince = 0
        break
      case 'empty':
        // "All gone" is logged when someone notices, which can be after it ran out: a slight
        // under-estimate of the rate. The app asks "when did it run out?" to keep this honest.
        close(0, ms, 1)
        anchor = { qty: 0, ms }
        added = removed = usesSince = 0
        break
      case 'purchase':
        if (anchor && anchor.qty + added - removed - usesSince <= 0) {
          // Restocked from empty: time spent with none in the house is not usage time.
          anchor = { qty: q, ms }
          added = removed = usesSince = 0
        } else if (anchor) {
          added += q
        }
        break
      case 'discard':
        if (anchor) removed += q
        break
      case 'plenty':
        // A minimum, not a count: nothing to learn from directly. If it's more than the last count
        // plus purchases allows, something since that count was off, so don't learn from that stretch.
        if (anchor && anchor.qty + added - removed < q) {
          anchor = null
          added = removed = usesSince = 0
        }
        break
      case 'use':
        if (anchor) usesSince += q
        break
      case 'lasted':
        if (e.durationDays && e.durationDays > 0 && q > 0) obs.push({ used: q / pack, days: e.durationDays, endMs: ms, weight: 1.5 })
        break
      case 'low':
      case 'void':
        break
    }
  }

  // Logged "used one" taps since the last count are a lower bound on use so far.
  if (anchor && usesSince > 0) {
    const days = (nowMs - anchor.ms) / DAY
    if (days >= 1) obs.push({ used: usesSince / pack, days, endMs: nowMs, weight: 0.5 })
  }
  return obs
}

interface Rate {
  packsPerDay: number
  relSd: number
  n: number
  changed: 'up' | 'down' | null
}

function posterior(priorPacksPerDay: number, obs: Observation[], nowMs: number, halfLife: number) {
  const priorDays = Math.min(21, Math.max(3, PRIOR_PACKS / priorPacksPerDay))
  let alpha = priorPacksPerDay * priorDays
  let beta = priorDays
  for (const o of obs) {
    const age = Math.max(0, (nowMs - o.endMs) / DAY)
    const w = o.weight * Math.pow(0.5, age / halfLife)
    alpha += w * o.used
    beta += w * o.days
  }
  return { alpha, beta, mean: alpha / beta }
}

export function learnRate(item: ForecastItem, obs: Observation[], nowMs: number): Rate {
  const prior = 1 / Math.max(0.25, item.priorDaysPerPackage)
  let post = posterior(prior, obs, nowMs, HALF_LIFE)
  let changed: Rate['changed'] = null

  // Sudden change: the two latest intervals both disagree with the history before them by 2x.
  if (obs.length >= 3) {
    const sorted = [...obs].sort((a, b) => a.endMs - b.endMs)
    const recent = sorted.slice(-2).map((o) => o.used / o.days)
    const before = posterior(prior, sorted.slice(0, -2), nowMs, HALF_LIFE).mean
    if (recent.every((r) => r > before * 2)) changed = 'up'
    else if (recent.every((r) => r < before / 2)) changed = 'down'
    if (changed) post = posterior(prior, obs, nowMs, FAST_HALF_LIFE)
  }

  // Spread between intervals (inconsistent items get wider bands).
  const rates = obs.filter((o) => o.days >= 1).map((o) => o.used / o.days)
  let cv = 0
  if (rates.length >= 2) {
    const mean = rates.reduce((s, r) => s + r, 0) / rates.length
    const variance = rates.reduce((s, r) => s + (r - mean) ** 2, 0) / (rates.length - 1)
    cv = mean > 0 ? Math.sqrt(variance) / mean : 0
  }
  // A bare starting guess is treated as roughly +/-50%, not wider: wide enough to ask about close
  // calls, narrow enough not to double every shopping list on day one.
  const relSd = Math.min(1.2, Math.max(0.12, Math.sqrt(1 / Math.max(post.alpha, 4) + cv * cv)))
  return { packsPerDay: post.mean, relSd, n: obs.length, changed }
}

// ---------------------------------------------------------------------------------------------
// Forecast

function weekdayOf(date: IsoDate): string {
  return WEEKDAY_NAMES[dayOfWeek(date)] ?? date
}

/**
 * How much is probably left: the logged amounts walked forward in time, using up `rate` per day
 * between every change, so what was used before a purchase isn't forgotten. A logged "used" counts
 * as at least what the rate says went in that time; a discard comes on top of it.
 * `guessed` is how much of the drop since the last count is the rate's guess, not a logged amount.
 */
function walkEstimate(events: InventoryEvent[], rate: number, nowMs: number): { qty: number | null; guessed: number } {
  let qty: number | null = null
  let guessed = 0
  let clock = 0
  for (const e of activeEvents(events).sort(chronological)) {
    const ms = Date.parse(e.occurredAt)
    const amount = e.qtyBase !== null && Number.isFinite(e.qtyBase) && e.qtyBase > 0 ? e.qtyBase : 0
    const due = qty === null ? 0 : Math.min(qty, rate * Math.max(0, (ms - clock) / DAY))
    switch (e.type) {
      case 'count':
      case 'empty':
        qty = e.type === 'count' ? amount : 0
        guessed = 0
        break
      case 'purchase': {
        const before: number = (qty ?? 0) - due
        guessed = before > 0 ? guessed + due : 0
        qty = before + amount
        break
      }
      case 'plenty': {
        // At least `amount`: a lower estimate is raised to it. It's a minimum, not a count, so the
        // raised amount still reads as an estimate.
        const before: number = (qty ?? 0) - due
        if (before >= amount) {
          guessed += due
          qty = before
        } else {
          qty = amount
          guessed = amount
        }
        break
      }
      case 'use':
        if (qty === null) continue
        guessed += Math.max(0, due - amount)
        qty = Math.max(0, qty - Math.max(due, amount))
        break
      case 'discard':
        if (qty === null) continue
        guessed += due
        qty = Math.max(0, qty - due - amount)
        break
      default:
        continue
    }
    clock = ms
  }
  if (qty === null) return { qty: null, guessed: 0 }
  const tail = Math.min(qty, rate * Math.max(0, (nowMs - clock) / DAY))
  return { qty: qty - tail, guessed: qty > 0 ? guessed + tail : 0 }
}

export function forecastItem(item: ForecastItem, events: InventoryEvent[], ctx: ForecastContext): Forecast {
  const pack = item.packageQty > 0 ? item.packageQty : 1
  const mine = events.filter((e) => e.itemId === item.id)
  const obs = observations(item, mine, ctx.nowMs)
  const learned = learnRate(item, obs, ctx.nowMs)
  const rate = learned.packsPerDay * pack
  const stock = foldStock({ id: item.id, minOnHand: item.minOnHand, lowLine: item.lowLine }, mine)

  // When did anyone last change the amount? Decay only the time since then.
  const lastSignal = activeEvents(mine)
    .filter((e) => e.type === 'count' || e.type === 'empty' || e.type === 'purchase' || e.type === 'use' || e.type === 'discard' || e.type === 'plenty')
    .reduce<InventoryEvent | null>((latest, e) => (!latest || Date.parse(e.occurredAt) >= Date.parse(latest.occurredAt) ? e : latest), null)
  const lastSignalMs = lastSignal === null ? null : Date.parse(lastSignal.occurredAt)
  const daysSinceUpdate = lastSignalMs === null ? null : Math.max(0, (ctx.nowMs - lastSignalMs) / DAY)

  let estimate: number | null = null
  let isEstimate = false
  if (stock.qty !== null) {
    const walked = walkEstimate(mine, rate, ctx.nowMs)
    estimate = walked.qty
    isEstimate = walked.guessed > pack * 0.05
  }

  // Status from the estimate. A guess reaching zero says "probably out" (low), never "out":
  // only a person can say it's all gone.
  // Running low: someone said so, the amount is at or below the item's line, or the forecast says
  // it runs out within two days.
  const daysLeftNow = estimate !== null && rate > 0 ? estimate / rate : null
  let status: StockStatus
  if (stock.qty === 0) status = 'out'
  else if (stock.flaggedLow) status = 'low'
  else if (estimate !== null && (estimate === 0 || (item.lowLine > 0 && estimate <= item.lowLine) || (daysLeftNow !== null && daysLeftNow <= LOW_DAYS))) status = 'low'
  else status = estimate === null ? 'unknown' : 'ok'

  // Confidence: evidence, consistency, and how stale the estimate is.
  const levels: Confidence[] = ['low', 'medium', 'high']
  let level = learned.n === 0 ? 0 : learned.n < 3 ? 1 : 2
  if (learned.relSd > 0.6) level -= 1
  const packLife = rate > 0 ? pack / rate : Infinity
  if (daysSinceUpdate !== null && daysSinceUpdate > Math.max(7, 1.5 * packLife)) level -= 1
  if (estimate === null) level = 0
  const confidence = levels[Math.max(0, Math.min(2, level))] ?? 'low'

  // The latest amount anyone gave is "plenty" (not a count, purchase or all gone), and it still looks
  // fine. Shown as "Plenty" only while nothing needs buying (see below): plenty covers the next trip.
  const lastAmount = activeEvents(mine)
    .filter((e) => e.type === 'count' || e.type === 'empty' || e.type === 'purchase' || e.type === 'plenty')
    .sort(chronological)
    .at(-1)
  const saidPlentyLast = lastAmount?.type === 'plenty' && status === 'ok'

  const d = Math.max(0, daysBetweenIso(ctx.today, ctx.nextTrip))
  const daysLeft = estimate !== null && rate > 0 ? estimate / rate : null
  const runOutDate = daysLeft !== null && Number.isFinite(daysLeft) ? addDays(ctx.today, Math.floor(daysLeft)) : null

  // Uncertainty in what's left at a horizon of h days.
  const stockSd = (h: number) => {
    const drift = rate * (daysSinceUpdate ?? 0) * learned.relSd * 0.5
    const demand = rate * h * learned.relSd
    return Math.sqrt(drift * drift + demand * demand) || 1e-9
  }
  const pAtLeast = (h: number, qty: number) => (estimate === null ? null : normalCdf((estimate - rate * h - qty) / stockSd(h)))

  const pLastsToTrip = pAtLeast(d, 0)
  const service = SERVICE[item.importance] - (item.perishable && (item.shelfLifeDays ?? 99) <= 7 ? 0.05 : 0)

  // How much to buy: cover the cycle after the trip at this item's service level, plus the low line,
  // minus what's probably left at the trip. Perishables are capped at what gets used before spoiling.
  const projectedAtTrip = estimate === null ? 0 : Math.max(0, estimate - rate * d)
  const cycleDemand = rate * ctx.cycleDays * (1 + normalQuantile(service) * learned.relSd)
  // A hand-set minimum is kept in reserve; the household low line is a warning sign, not stock to hold.
  const target = cycleDemand + item.minOnHand
  // What "plenty" means right now: enough to get through the trip and the cycle after it at the
  // best-guess rate, plus a day so it doesn't tip back onto the list by evening.
  const plentyQty = Math.max(1, Math.ceil(rate * (d + 1) + target))
  const need = Math.max(0, target - projectedAtTrip)
  let packages = Math.max(1, Math.ceil(need / pack - 0.15))
  let cappedForShelfLife = false
  if (item.perishable && item.shelfLifeDays) {
    const usable = rate * item.shelfLifeDays - projectedAtTrip
    const cap = Math.max(1, Math.floor(usable / pack + 0.15))
    if (cap < packages) {
      packages = cap
      cappedForShelfLife = true
    }
  }

  const decide = (r: number): Advice => {
    if (estimate === null) return 'check'
    if (status === 'out') return item.importance === 'essential' && d >= 2 ? 'buy_soon' : 'trip'
    const sd = (h: number) => Math.sqrt((r * (daysSinceUpdate ?? 0) * learned.relSd * 0.5) ** 2 + (r * h * learned.relSd) ** 2) || 1e-9
    // Likely gone a day (essentials) or two (others) before the trip: worth a run to the store.
    const margin = item.importance === 'essential' ? 1 : 2
    if (d >= margin + 1 && 1 - normalCdf((estimate - r * (d - margin)) / sd(d - margin)) >= 0.6) return 'buy_soon'
    const atTrip = Math.max(0, estimate - r * d)
    const demand = r * ctx.cycleDays * (1 + normalQuantile(service) * learned.relSd)
    if (status === 'low' || atTrip < demand + item.minOnHand) return 'trip'
    return 'none'
  }

  let advice = decide(rate)
  let closeCall = false
  // Ask a human when the evidence is thin and the answer flips within the plausible range.
  // Not right after someone updated it, though: they just told us.
  // If the best guess says to buy it, it stays on the list and is asked about too: a close call
  // must never take something that needs buying off the list. It only counts as a close call when
  // a slower rate would say skip it; "this trip or sooner" is a buy either way.
  // Someone said "plenty" this past week: don't ask again yet (a plenty adds no exact evidence,
  // so without this an uncertain item would be asked about every two days).
  const saidPlenty = lastSignal?.type === 'plenty' && daysSinceUpdate !== null && daysSinceUpdate < ctx.cycleDays
  const recentlyTold = (daysSinceUpdate !== null && daysSinceUpdate < 2) || saidPlenty
  if (confidence === 'low' && !recentlyTold && advice !== 'buy_soon' && status !== 'out' && status !== 'low') {
    if (decide(rate * 0.7) !== decide(rate * 1.4)) {
      if (advice === 'trip') closeCall = decide(rate * 0.7) === 'none'
      else advice = 'check'
    }
  }
  if (estimate !== null && confidence !== 'high' && daysSinceUpdate !== null && daysSinceUpdate > Math.max(14, 2 * packLife) && advice === 'none') {
    advice = 'check'
  }

  const plenty = saidPlentyLast && advice === 'none'

  const reason = explain({ advice, closeCall, status, estimate, isEstimate, daysLeft, runOutDate, d, ctx, cappedForShelfLife, changed: learned.changed })

  return {
    rate,
    rateSource: learned.n > 0 ? 'learned' : 'guess',
    observations: learned.n,
    usageChanged: learned.changed,
    estimate,
    isEstimate,
    daysSinceUpdate,
    daysLeft,
    runOutDate,
    status,
    confidence,
    pLastsToTrip,
    advice,
    closeCall,
    plentyQty,
    plenty,
    packages,
    cappedForShelfLife,
    reason,
  }
}

function daysBetweenIso(from: IsoDate, to: IsoDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)
}

function explain(f: {
  advice: Advice
  closeCall: boolean
  status: StockStatus
  estimate: number | null
  isEstimate: boolean
  daysLeft: number | null
  runOutDate: IsoDate | null
  d: number
  ctx: ForecastContext
  cappedForShelfLife: boolean
  changed: 'up' | 'down' | null
}): string {
  const parts: string[] = []
  const when = (date: IsoDate | null) => {
    if (!date) return null
    const days = daysBetweenIso(f.ctx.today, date)
    if (days <= 0) return 'today'
    if (days === 1) return 'tomorrow'
    if (days < 7) return weekdayOf(date)
    return `in about ${weeks(days)}`
  }
  const weeks = (days: number) => {
    const n = Math.round(days / 7)
    return `${n} week${n === 1 ? '' : 's'}`
  }
  switch (f.advice) {
    case 'check':
      parts.push(f.estimate === null ? "Not sure how much is left" : 'Could go either way, a quick look helps')
      break
    case 'buy_soon':
      parts.push(f.status === 'out' ? 'All gone, and the trip is a while away' : `Likely runs out ${when(f.runOutDate) ?? 'soon'}, before the trip`)
      break
    case 'trip':
      if (f.status === 'out') parts.push('All gone')
      else if (f.status === 'low') {
        if (f.isEstimate && f.estimate === 0) parts.push('Probably out by now')
        else if (f.daysLeft !== null && f.daysLeft <= LOW_DAYS) parts.push(f.daysLeft < 1 ? 'Running low, about a day left' : 'Running low, about 2 days left')
        else parts.push('Running low')
      }
      else {
        const following = addDays(f.ctx.nextTrip, f.ctx.cycleDays)
        const far = daysBetweenIso(f.ctx.today, following) >= 7
        parts.push(`Won't last until ${far ? 'next ' : ''}${weekdayOf(following)}`)
        if (f.closeCall) parts.push("but it's a close call")
      }
      break
    case 'none': {
      const days = f.runOutDate ? daysBetweenIso(f.ctx.today, f.runOutDate) : null
      if (days !== null && days >= 7) parts.push(`Should last about ${weeks(days).replace(' ', ' more ')}`)
      else {
        const w = when(f.runOutDate)
        parts.push(w ? `Should last until ${w}` : 'Plenty for now')
      }
      break
    }
  }
  if (f.changed === 'up') parts.push('using more lately')
  if (f.changed === 'down') parts.push('using less lately')
  if (f.cappedForShelfLife) parts.push("kept small so it won't spoil")
  return parts.join(', ')
}

export function forecastAll(items: ForecastItem[], events: InventoryEvent[], ctx: ForecastContext): Map<string, Forecast> {
  const byItem = new Map<string, InventoryEvent[]>()
  for (const e of events) {
    const list = byItem.get(e.itemId)
    if (list) list.push(e)
    else byItem.set(e.itemId, [e])
  }
  return new Map(items.map((item) => [item.id, forecastItem(item, byItem.get(item.id) ?? [], ctx)]))
}

/**
 * The few items worth a human glance: thin evidence where the answer matters most.
 * "check" items are off the list; close calls are on it (and skipped if someone took them off).
 * Off-list items come first: a close call is already in front of people on the list.
 */
export function checkThese(items: { id: string; importance: Importance; archived: boolean }[], forecasts: Map<string, Forecast>, onList: Set<string>, limit = 5): string[] {
  const rank: Record<Importance, number> = { essential: 0, normal: 1, optional: 2 }
  const worthAsking = (id: string) => {
    const f = forecasts.get(id)
    if (!f) return false
    return f.closeCall ? onList.has(id) : f.advice === 'check' && !onList.has(id)
  }
  return items
    .filter((i) => !i.archived && worthAsking(i.id))
    .sort(
      (a, b) =>
        Number(forecasts.get(a.id)?.closeCall ?? false) - Number(forecasts.get(b.id)?.closeCall ?? false) ||
        rank[a.importance] - rank[b.importance] ||
        (forecasts.get(b.id)?.daysSinceUpdate ?? 99) - (forecasts.get(a.id)?.daysSinceUpdate ?? 99),
    )
    .slice(0, limit)
    .map((i) => i.id)
}
