// Row shapes from Supabase, mapped to the app's domain types.
import type { InventoryEvent, EventType, StockItem } from '../domain/stock'
import { householdLowLine } from '../domain/lowLine'
import { smartDaysPerPackage } from '../domain/priors'
import type { ForecastItem } from '../domain/forecast'
import type { OverrideAction } from '../domain/list'
import type { BaseUnit, Importance, Location, TrackingMode } from '../domain/staples'
import type { PackageInfo } from '../domain/format'

export interface Store {
  id: string
  name: string
  sort: number
}

export interface Item {
  id: string
  name: string
  brand: string | null
  storeId: string | null
  location: Location
  baseUnit: BaseUnit
  trackingMode: TrackingMode
  importance: Importance
  perishable: boolean
  shelfLifeDays: number | null
  minOnHand: number
  /** Starting guess: days one package lasts (null = smart default). */
  priorDaysPerPackage: number | null
  archived: boolean
  pkg: (PackageInfo & { id: string }) | null
  /** Every package size for this item, default first. */
  pkgs: PackageOption[]
}

export interface PackageOption {
  id: string
  label: string
  qty: number
  isDefault: boolean
}

export interface Trip {
  id: string
  plannedFor: string
  startedAt: string | null
  startedBy: string | null
  storeId: string | null
}

export interface Override {
  itemId: string
  action: OverrideAction
  qtyPackages: number | null
}

export interface ItemRow {
  id: string
  name: string
  brand: string | null
  store_id: string | null
  location: Location
  base_unit: BaseUnit
  tracking_mode: TrackingMode
  importance: Importance
  perishable: boolean
  shelf_life_days: number | null
  min_on_hand: number | string
  prior_days_per_package: number | string | null
  archived_at: string | null
  package_size: { id: string; label: string; base_qty: number | string; is_default: boolean }[]
}

export function toItem(r: ItemRow): Item {
  const pkg = r.package_size.find((p) => p.is_default) ?? r.package_size[0] ?? null
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    storeId: r.store_id,
    location: r.location,
    baseUnit: r.base_unit,
    trackingMode: r.tracking_mode,
    importance: r.importance,
    perishable: r.perishable,
    shelfLifeDays: r.shelf_life_days,
    minOnHand: Number(r.min_on_hand),
    priorDaysPerPackage: r.prior_days_per_package == null ? null : Number(r.prior_days_per_package),
    archived: r.archived_at !== null,
    pkg: pkg ? { id: pkg.id, label: pkg.label, qty: Number(pkg.base_qty) } : null,
    pkgs: r.package_size
      .map((p) => ({ id: p.id, label: p.label, qty: Number(p.base_qty), isDefault: p.id === pkg?.id }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
  }
}

export interface EventRow {
  id: string
  item_id: string
  type: EventType
  qty_base: number | string | null
  occurred_at: string
  recorded_at: string
  member_id: string | null
  voids_event_id: string | null
  duration_days?: number | string | null
}

export function toEvent(r: EventRow): InventoryEvent {
  return {
    id: r.id,
    itemId: r.item_id,
    type: r.type,
    qtyBase: r.qty_base === null ? null : Number(r.qty_base),
    occurredAt: r.occurred_at,
    recordedAt: r.recorded_at,
    memberId: r.member_id,
    voidsEventId: r.voids_event_id,
    durationDays: r.duration_days == null ? null : Number(r.duration_days),
  }
}

/** Base units in one package (a package-less item counts singles). */
export function packageQty(item: Item): number {
  return item.pkg?.qty ?? 1
}

/** The running-low line for this item in a household of `peopleCount`. */
export function lowLineOf(item: Item, peopleCount: number): number {
  return householdLowLine({ minOnHand: item.minOnHand, baseUnit: item.baseUnit, packageQty: packageQty(item) }, peopleCount)
}

/** Stock fold inputs, with the household-sized running-low line. */
export function stockItems(items: Item[], peopleCount: number): StockItem[] {
  return items.map((i) => ({ id: i.id, minOnHand: i.minOnHand, lowLine: lowLineOf(i, peopleCount) }))
}

/** The starting guess for this item: the household's answer, or the smart default. */
export function priorDaysOf(item: Item, peopleCount: number): number {
  return item.priorDaysPerPackage ?? smartDaysPerPackage(item, peopleCount)
}

/** Forecast inputs, sized to the household. */
export function forecastItems(items: Item[], peopleCount: number): ForecastItem[] {
  return items.map((i) => ({
    id: i.id,
    minOnHand: i.minOnHand,
    lowLine: lowLineOf(i, peopleCount),
    packageQty: packageQty(i),
    priorDaysPerPackage: priorDaysOf(i, peopleCount),
    trackingMode: i.trackingMode,
    importance: i.importance,
    perishable: i.perishable,
    shelfLifeDays: i.shelfLifeDays,
  }))
}
