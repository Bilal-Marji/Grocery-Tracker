// Current stock is a fold over the append-only event log (see supabase/migrations).
// Phase 1 is exact bookkeeping only: what people logged. Rate-based estimation comes in Phase 2.

export type EventType = 'purchase' | 'use' | 'discard' | 'count' | 'empty' | 'low' | 'lasted' | 'void' | 'plenty'

export interface InventoryEvent {
  id: string
  itemId: string
  type: EventType
  /** Base units (count, g, ml). Meaning depends on type; null for empty / low / void.
   *  For 'plenty' it's a minimum: at least this much, enough until after the next trip. */
  qtyBase: number | null
  occurredAt: string
  recordedAt: string
  memberId: string | null
  voidsEventId: string | null
  /** Only on 'lasted' reports: how many days the amount lasted. */
  durationDays?: number | null
}

export type StockStatus = 'unknown' | 'ok' | 'low' | 'out'

export interface StockState {
  /** Base units on hand, or null when nobody has told us yet. */
  qty: number | null
  status: StockStatus
  /** Someone said "running low" since the last purchase or count. */
  flaggedLow: boolean
  lastChangeAt: string | null
}

export interface StockItem {
  id: string
  minOnHand: number
  /** At or below this many base units the item is "running low" (see lowLine.ts). */
  lowLine?: number
}

const UNKNOWN: StockState = { qty: null, status: 'unknown', flaggedLow: false, lastChangeAt: null }

/** Events that still count: voids and the events they cancel are removed. */
export function activeEvents(events: InventoryEvent[]): InventoryEvent[] {
  // A void can itself be voided ("undo the undo"): only voids still in effect cancel their target.
  const voidersOf = new Map<string, InventoryEvent[]>()
  for (const e of events) {
    if (e.type !== 'void' || !e.voidsEventId) continue
    const list = voidersOf.get(e.voidsEventId)
    if (list) list.push(e)
    else voidersOf.set(e.voidsEventId, [e])
  }
  const memo = new Map<string, boolean>()
  const isVoided = (id: string, seen: Set<string>): boolean => {
    const cached = memo.get(id)
    if (cached !== undefined) return cached
    if (seen.has(id)) return false // malformed cycle: ignore
    seen.add(id)
    const result = (voidersOf.get(id) ?? []).some((v) => !isVoided(v.id, seen))
    seen.delete(id)
    memo.set(id, result)
    return result
  }
  return events.filter((e) => e.type !== 'void' && !isVoided(e.id, new Set()))
}

/** The latest purchase, count or "plenty" of an item that still counts (not undone), or null. */
export function lastRestock(itemId: string, events: InventoryEvent[]): InventoryEvent | null {
  let last: InventoryEvent | null = null
  for (const e of activeEvents(events.filter((ev) => ev.itemId === itemId))) {
    if ((e.type === 'purchase' || e.type === 'count' || e.type === 'plenty') && (!last || chronological(e, last) > 0)) last = e
  }
  return last
}

/**
 * When to record "all gone" that someone says happened at `chosenMs`.
 * Stock is replayed in time order, so an "all gone" dated before the latest purchase or count
 * (or "plenty") would be undone by it and the item would still look stocked. It must have run out
 * after that purchase or count, somewhere up to now: record the midpoint, the fairest guess for learning.
 */
export function ranOutAt(itemId: string, events: InventoryEvent[], chosenMs: number, nowMs: number): { ms: number; adjusted: boolean } {
  const last = lastRestock(itemId, events)
  const lastMs = last ? Date.parse(last.occurredAt) : Number.NaN
  if (!Number.isFinite(lastMs) || chosenMs > lastMs) return { ms: chosenMs, adjusted: false }
  // A purchase or count dated in the future (a phone clock off): a second after it, so it still reads as gone.
  if (lastMs >= nowMs) return { ms: lastMs + 1000, adjusted: true }
  return { ms: Math.round(lastMs + (nowMs - lastMs) / 2), adjusted: true }
}

function chronological(a: InventoryEvent, b: InventoryEvent): number {
  return a.occurredAt.localeCompare(b.occurredAt) || a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id)
}

export function foldStock(item: StockItem, events: InventoryEvent[]): StockState {
  let qty: number | null = null
  let flaggedLow = false
  let lastChangeAt: string | null = null

  for (const e of activeEvents(events.filter((ev) => ev.itemId === item.id)).sort(chronological)) {
    // Bad input (NaN, Infinity, negative) must never make stock negative or NaN.
    const amount = e.qtyBase !== null && Number.isFinite(e.qtyBase) && e.qtyBase > 0 ? e.qtyBase : 0
    switch (e.type) {
      case 'purchase':
        qty = (qty ?? 0) + amount
        flaggedLow = false
        break
      case 'use':
      case 'discard':
        if (qty !== null) qty = Math.max(0, qty - amount)
        break
      case 'count':
        qty = amount
        flaggedLow = false
        break
      case 'plenty':
        // At least this much: raises a lower amount, never lowers a higher one.
        qty = Math.max(qty ?? 0, amount)
        flaggedLow = false
        break
      case 'empty':
        qty = 0
        flaggedLow = false
        break
      case 'low':
        flaggedLow = true
        break
      case 'lasted':
      case 'void':
        continue
    }
    lastChangeAt = e.occurredAt
  }

  if (lastChangeAt === null) return UNKNOWN
  return { qty, status: statusOf(qty, flaggedLow, item.lowLine ?? item.minOnHand), flaggedLow, lastChangeAt }
}

function statusOf(qty: number | null, flaggedLow: boolean, lowLine: number): StockStatus {
  if (qty === 0) return 'out'
  if (flaggedLow) return 'low'
  if (qty !== null && lowLine > 0 && qty <= lowLine) return 'low'
  return qty === null ? 'unknown' : 'ok'
}

export function foldAll(items: StockItem[], events: InventoryEvent[]): Map<string, StockState> {
  const byItem = new Map<string, InventoryEvent[]>()
  for (const e of events) {
    const list = byItem.get(e.itemId)
    if (list) list.push(e)
    else byItem.set(e.itemId, [e])
  }
  return new Map(items.map((item) => [item.id, foldStock(item, byItem.get(item.id) ?? [])]))
}
