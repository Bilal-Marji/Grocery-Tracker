import type { PackageOption } from './model'

/** Base quantity for `packs` of the chosen size (falls back to the default, then 1). */
export function purchasedQty(packs: number, pkgs: PackageOption[], pkgId?: string): number {
  const size = pkgs.find((p) => p.id === pkgId) ?? pkgs.find((p) => p.isDefault) ?? pkgs[0]
  return packs * (size?.qty ?? 1)
}
