// When does an item count as "running low" for this household?
// Until real usage rates are learned (Phase 2), the app uses a simple, explainable rule sized to the
// household: about a quarter of a package per two people, never more than one package. Whole-item
// things (eggs, lemons, loaves) round down, so a single loaf or lemon only flips to "running low"
// when someone says so (otherwise the last one would always look low). A hand-set minimum wins.
import type { BaseUnit } from './staples'

export interface LowLineItem {
  minOnHand: number
  baseUnit: BaseUnit
  /** Base units in one package. */
  packageQty: number
}

export function householdLowLine(item: LowLineItem, peopleCount: number): number {
  if (item.minOnHand > 0) return item.minOnHand
  const people = Math.min(20, Math.max(1, Math.round(peopleCount)))
  const pack = item.packageQty > 0 ? item.packageQty : 1
  const line = Math.min(pack, pack * 0.25 * (people / 2))
  return item.baseUnit === 'count' ? Math.floor(line) : Math.round(line)
}
