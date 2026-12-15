import type { BaseUnit } from './staples'

export interface PackageInfo {
  label: string
  qty: number
}

function trim(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

/** "600 ml", "1.5 L", "454 g", "1.2 kg", "7". */
export function formatBase(qty: number, unit: BaseUnit): string {
  if (unit === 'ml') return qty >= 1000 ? `${trim(qty / 1000)} L` : `${Math.round(qty)} ml`
  if (unit === 'g') return qty >= 1000 ? `${trim(qty / 1000)} kg` : `${Math.round(qty)} g`
  return trim(qty)
}

/**
 * Stock on hand in friendly words, e.g. "About 1 × 2 L carton" or "7 left".
 * `estimated` marks the app's own guess: whole counts become "About 6 left", and a guess at zero
 * reads "Probably out" (only a person can say "All gone").
 */
export function formatOnHand(qty: number | null, unit: BaseUnit, pkg: PackageInfo | null, estimated = false): string {
  if (qty === null || !Number.isFinite(qty)) return 'Not sure yet'
  if (qty <= 0) return estimated ? 'Probably out' : 'All gone'
  if (unit === 'count') return estimated ? `About ${Math.max(1, Math.round(qty))} left` : `${trim(qty)} left`
  if (pkg && pkg.qty > 0) {
    const packs = Math.round((qty / pkg.qty) * 2) / 2
    if (packs >= 1) return `About ${trim(packs)} × ${pkg.label}`
  }
  return `About ${formatBase(qty, unit)}`
}

/** List quantity, e.g. "2 × 2 L carton" or "1 × Dozen". */
export function formatPackages(n: number, pkg: PackageInfo | null): string {
  return pkg ? `${trim(n)} × ${pkg.label}` : trim(n)
}

export function formatPrice(cents: number): string {
  return (cents / 100).toLocaleString(undefined, { style: 'currency', currency: 'CAD' })
}

/** "$5.49" or "5.49" or "5" → 549; empty → null; invalid → undefined. */
export function parsePrice(input: string): number | null | undefined {
  const cleaned = input.replace(/[$\s,]/g, '')
  if (cleaned === '') return null
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined
  return Math.round(parseFloat(cleaned) * 100)
}

/** "Added 6 · already had Milk and Eggs", for a staples batch where some were already there. */
export function skippedMessage(added: number, skipped: string[]): string {
  const names = skipped.length <= 2 ? skipped.join(' and ') : `${skipped.slice(0, 2).join(', ')} and ${skipped.length - 2} more`
  return added === 0 ? `You already had ${skipped.length === 1 ? 'that' : 'all of those'}` : `Added ${added} · already had ${names}`
}
