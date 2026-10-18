// The grocery list is derived, never stored: items that are out or running low, plus what someone
// pinned, minus what someone dismissed for this trip. One entry per item by construction.
import type { StockState } from './stock'

export type OverrideAction = 'pin' | 'dismiss' | 'adjust'

export interface ListOverride {
  itemId: string
  action: OverrideAction
  qtyPackages: number | null
}

export type ListReason = 'out' | 'low' | 'added'

export interface ListEntry {
  itemId: string
  reason: ListReason
  qtyPackages: number
  /** Someone changed the quantity by hand. */
  adjusted: boolean
}

export interface ListItem {
  id: string
  name: string
  archived: boolean
}

const REASON_ORDER: Record<ListReason, number> = { out: 0, low: 1, added: 2 }

export function deriveList(items: ListItem[], stock: Map<string, StockState>, overrides: ListOverride[]): ListEntry[] {
  const byItem = new Map(overrides.map((o) => [o.itemId, o]))
  const entries: (ListEntry & { name: string })[] = []

  for (const item of items) {
    if (item.archived) continue
    const override = byItem.get(item.id)
    if (override?.action === 'dismiss') continue
    const status = stock.get(item.id)?.status
    const reason: ListReason | null =
      status === 'out' ? 'out' : status === 'low' ? 'low' : override?.action === 'pin' ? 'added' : null
    if (!reason) continue
    const qty = override?.qtyPackages ?? 1
    entries.push({ itemId: item.id, reason, qtyPackages: qty, adjusted: override?.qtyPackages != null, name: item.name })
  }

  return entries
    .sort((a, b) => REASON_ORDER[a.reason] - REASON_ORDER[b.reason] || a.name.localeCompare(b.name))
    .map(({ name: _name, ...entry }) => entry)
}
