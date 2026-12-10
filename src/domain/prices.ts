import type { BaseUnit } from './staples'

/** One priced purchase from the household's own history. */
export interface PricedPurchase {
  /** The inventory_event id, so undone (voided) purchases can be dropped. */
  eventId?: string
  itemId: string
  qtyBase: number
  priceCents: number
  storeId: string | null
  occurredAt: string
}

export interface StorePrice {
  storeId: string | null
  unitCents: number
  occurredAt: string
}

const DAY = 86_400_000
export const PRICE_WINDOW_DAYS = 90

/** Unit label: per litre for ml, per kg for g, each for count. */
export function unitLabel(baseUnit: BaseUnit): string {
  return baseUnit === 'ml' ? 'L' : baseUnit === 'g' ? 'kg' : 'ea'
}

/** Price in cents per L / kg / each, or null if the purchase has no usable quantity. */
export function unitPriceCents(p: Pick<PricedPurchase, 'qtyBase' | 'priceCents'>, baseUnit: BaseUnit): number | null {
  if (!(p.qtyBase > 0) || !(p.priceCents >= 0)) return null
  const per = baseUnit === 'count' ? 1 : 1000
  return (p.priceCents / p.qtyBase) * per
}

const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' })

export function formatCad(cents: number): string {
  return cad.format(Math.round(cents) / 100)
}

export function formatUnitPrice(unitCents: number, baseUnit: BaseUnit): string {
  return `${formatCad(unitCents)}/${unitLabel(baseUnit)}`
}

/** Latest unit price at each store (newest purchase wins), newest first. */
export function latestByStore(purchases: PricedPurchase[], baseUnit: BaseUnit): StorePrice[] {
  const byStore = new Map<string | null, StorePrice>()
  for (const p of purchases) {
    const unit = unitPriceCents(p, baseUnit)
    if (unit === null) continue
    const prev = byStore.get(p.storeId)
    if (!prev || p.occurredAt > prev.occurredAt) byStore.set(p.storeId, { storeId: p.storeId, unitCents: unit, occurredAt: p.occurredAt })
  }
  return [...byStore.values()].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
}

/** Cheapest store by latest unit price among purchases in the last 90 days. Ties go to the more recent. */
export function cheapestStore(purchases: PricedPurchase[], baseUnit: BaseUnit, now = Date.now()): StorePrice | null {
  const cutoff = now - PRICE_WINDOW_DAYS * DAY
  const recent = purchases.filter((p) => p.storeId !== null && new Date(p.occurredAt).getTime() >= cutoff)
  const latest = latestByStore(recent, baseUnit)
  let best: StorePrice | null = null
  for (const s of latest) if (!best || s.unitCents < best.unitCents) best = s
  return best
}

/** e.g. "Cheapest at Costco: $1.89/L (Metro $2.49/L)". Null when there is nothing to compare. */
export function priceLine(
  purchases: PricedPurchase[],
  baseUnit: BaseUnit,
  storeName: (id: string | null) => string,
  now = Date.now(),
): string | null {
  const best = cheapestStore(purchases, baseUnit, now)
  if (!best) return null
  const cutoff = now - PRICE_WINDOW_DAYS * DAY
  const others = latestByStore(
    purchases.filter((p) => p.storeId !== null && p.storeId !== best.storeId && new Date(p.occurredAt).getTime() >= cutoff),
    baseUnit,
  ).sort((a, b) => a.unitCents - b.unitCents)
  const head = `${others.length ? 'Cheapest at' : 'Last paid at'} ${storeName(best.storeId)}: ${formatUnitPrice(best.unitCents, baseUnit)}`
  if (!others.length) return head
  return `${head} (${others
    .slice(0, 2)
    .map((o) => `${storeName(o.storeId)} ${formatUnitPrice(o.unitCents, baseUnit)}`)
    .join(', ')})`
}
