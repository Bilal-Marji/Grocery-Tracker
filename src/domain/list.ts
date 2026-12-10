// The grocery list is derived, never stored: what's out or running low, what the predictions say
// won't last, plus what someone pinned, minus what someone dismissed for this trip.
// One entry per item by construction.
import type { StockState } from './stock'
import type { Forecast } from './forecast'

export type OverrideAction = 'pin' | 'dismiss' | 'adjust'

export interface ListOverride {
  itemId: string
  action: OverrideAction
  qtyPackages: number | null
}

/** soon: buy before the trip · out / low: logged · predicted: won't last the next cycle · added: by hand */
export type ListReason = 'soon' | 'out' | 'low' | 'predicted' | 'added'

export interface ListEntry {
  itemId: string
  reason: ListReason
  qtyPackages: number
  /** Someone changed the quantity by hand. */
  adjusted: boolean
  /** Why it's on the list, in plain words (from the forecast when there is one). */
  why: string | null
}

export interface ListItem {
  id: string
  name: string
  archived: boolean
}

const REASON_ORDER: Record<ListReason, number> = { soon: 0, out: 1, low: 2, predicted: 3, added: 4 }

export function deriveList(
  items: ListItem[],
  stock: Map<string, StockState>,
  overrides: ListOverride[],
  forecasts?: Map<string, Forecast>,
): ListEntry[] {
  const byItem = new Map(overrides.map((o) => [o.itemId, o]))
  const entries: (ListEntry & { name: string })[] = []

  for (const item of items) {
    if (item.archived) continue
    const override = byItem.get(item.id)
    if (override?.action === 'dismiss') continue
    const f = forecasts?.get(item.id)
    const status = f?.status ?? stock.get(item.id)?.status
    const reason: ListReason | null =
      f?.advice === 'buy_soon'
        ? 'soon'
        : status === 'out'
          ? 'out'
          : status === 'low'
            ? 'low'
            : f?.advice === 'trip'
              ? 'predicted'
              : override?.action === 'pin'
                ? 'added'
                : null
    if (!reason) continue
    const predicted = f?.packages
    // A bad forecast (NaN, 0, negative) must never put "NaN ×" or "0 ×" on the list.
    const suggested =
      reason === 'added' || predicted == null || !Number.isFinite(predicted) || predicted < 1 ? 1 : Math.ceil(predicted)
    entries.push({
      itemId: item.id,
      reason,
      qtyPackages: override?.qtyPackages ?? suggested,
      adjusted: override?.qtyPackages != null,
      why: reason === 'added' ? null : (f?.reason ?? null),
      name: item.name,
    })
  }

  return entries
    .sort((a, b) => REASON_ORDER[a.reason] - REASON_ORDER[b.reason] || a.name.localeCompare(b.name))
    .map(({ name: _name, ...entry }) => entry)
}
