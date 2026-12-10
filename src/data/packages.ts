import type { Client } from '../lib/supabase'
import type { PackageOption } from './model'

/** A package size as edited in the form; `id` is absent for new sizes. */
export interface PackageDraft {
  id?: string
  label: string
  qty: number
  isDefault: boolean
}

export interface PackagePlan {
  inserts: { label: string; base_qty: number; is_default: boolean }[]
  updates: { id: string; label: string; base_qty: number; is_default: boolean }[]
  deletes: string[]
}

/**
 * Work out the package_size writes needed to go from `existing` to `desired`.
 * Pure. Exactly one desired size ends up default (the first one if none is marked).
 */
export function planPackages(existing: PackageOption[], desired: PackageDraft[]): PackagePlan {
  const clean = desired.map((d) => ({ ...d, label: d.label.trim() || 'Pack', qty: d.qty > 0 ? d.qty : 1 }))
  const defIdx = Math.max(0, clean.findIndex((d) => d.isDefault))
  const rows = clean.map((d, i) => ({ ...d, isDefault: i === defIdx }))
  const byId = new Map(existing.map((e) => [e.id, e]))
  const keep = new Set(rows.map((r) => r.id).filter((id): id is string => !!id && byId.has(id)))
  const plan: PackagePlan = { inserts: [], updates: [], deletes: existing.filter((e) => !keep.has(e.id)).map((e) => e.id) }
  for (const r of rows) {
    const old = r.id ? byId.get(r.id) : undefined
    if (!old) plan.inserts.push({ label: r.label, base_qty: r.qty, is_default: r.isDefault })
    else if (old.label !== r.label || old.qty !== r.qty || old.isDefault !== r.isDefault)
      plan.updates.push({ id: old.id, label: r.label, base_qty: r.qty, is_default: r.isDefault })
  }
  return plan
}

/** Apply the package size edits for one item: deletes, then updates (defaults cleared first), then inserts. */
export async function savePackages(client: Client, householdId: string, itemId: string, existing: PackageOption[], desired: PackageDraft[]): Promise<void> {
  const plan = planPackages(existing, desired)
  if (plan.deletes.length) {
    const { error } = await client.from('package_size').delete().in('id', plan.deletes)
    if (error) throw error
  }
  for (const u of [...plan.updates].sort((a, b) => Number(a.is_default) - Number(b.is_default))) {
    const { error } = await client.from('package_size').update({ label: u.label, base_qty: u.base_qty, is_default: u.is_default }).eq('id', u.id)
    if (error) throw error
  }
  if (plan.inserts.length) {
    const { error } = await client.from('package_size').insert(plan.inserts.map((r) => ({ ...r, household_id: householdId, item_id: itemId })))
    if (error) throw error
  }
}

/** Base quantity for `packs` of the chosen size (falls back to the default, then 1). */
export function purchasedQty(packs: number, pkgs: PackageOption[], pkgId?: string): number {
  const size = pkgs.find((p) => p.id === pkgId) ?? pkgs.find((p) => p.isDefault) ?? pkgs[0]
  return packs * (size?.qty ?? 1)
}
