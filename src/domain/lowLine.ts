// When does an item count as "running low" for this household?
// A simple, explainable line sized to the household: about a quarter of a package per two people,
// never more than one package. Whole items (eggs, lemons, loaves) round to whole items and never
// go below one, so the last loaf or lemon counts as running low. A line set by hand always wins.
// The forecast adds a second trigger: anything predicted to run out within two days (forecast.ts).
import type { BaseUnit } from './staples'

export interface LowLineItem {
  minOnHand: number
  baseUnit: BaseUnit
  /** Base units in one package. */
  packageQty: number
}

export function householdLowLine(item: LowLineItem, peopleCount: number): number {
  if (item.minOnHand > 0) return item.minOnHand
  const people = Number.isFinite(peopleCount) ? Math.min(20, Math.max(1, Math.round(peopleCount))) : 2
  const pack = Number.isFinite(item.packageQty) && item.packageQty > 0 ? item.packageQty : 1
  const line = Math.min(pack, pack * 0.25 * (people / 2))
  return item.baseUnit === 'count' ? Math.max(1, Math.round(line)) : Math.round(line)
}
