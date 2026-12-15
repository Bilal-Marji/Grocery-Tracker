import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { addDays, localDateIn, nextShoppingDate } from '../domain/schedule'
import { foldAll, type EventType, type InventoryEvent, type StockState } from '../domain/stock'
import { checkThese, forecastAll, type Forecast } from '../domain/forecast'
import { deriveList, type ListEntry, type OverrideAction } from '../domain/list'
import type { BaseUnit, Importance, Location, TrackingMode } from '../domain/staples'
import type { Membership } from '../household/api'
import * as outbox from './outbox'
import { finishTripOnce, type FinishOutcome } from './finishTrip'
import { forecastItems, stockItems, toEvent, toItem, type EventRow, type Item, type ItemRow, type Override, type Store, type Trip } from './model'

export interface NewItem {
  /** Picked once when the form opens, so a retry after a lost answer doesn't add it twice. */
  id?: string
  name: string
  brand: string | null
  storeId: string | null
  location: Location
  baseUnit: BaseUnit
  trackingMode: TrackingMode
  importance: Importance
  perishable: boolean
  shelfLifeDays: number | null
  packageLabel: string
  packageQty: number
  /** Starting guess: days one package lasts this household (null = smart default). */
  priorDaysPerPackage: number | null
  /** Starting state: how much is in the house right now. */
  initial: 'have' | 'low' | 'out' | 'unknown'
}

/** One package size as saved: the id is picked by the app (new sizes too), so retries are safe. */
export interface SizeDraft {
  id: string
  label: string
  qty: number
  isDefault: boolean
}

export interface AddResult {
  /** A friendly message when nothing was saved, else null. */
  error: string | null
  /** Names the household already had, so they were skipped. */
  skipped: string[]
}

export type ItemPatch = Partial<Omit<NewItem, 'initial' | 'id'>> & {
  /** Running-low line in base units; 0 = automatic for the household. */
  minOnHand?: number
}

export interface Purchase {
  /** Event id, kept the same across retries of one review so nothing is recorded twice. */
  id: string
  itemId: string
  qtyBase: number
  priceCents: number | null
}

export interface HouseholdData {
  ready: boolean
  error: string | null
  items: Item[]
  stores: Store[]
  events: InventoryEvent[]
  stock: Map<string, StockState>
  /** Predictions per item (estimate-aware status, advice, reason). */
  forecasts: Map<string, Forecast>
  list: ListEntry[]
  /** Up to five items worth a quick look. */
  checks: string[]
  overrides: Override[]
  trip: Trip | null
  itemById: Map<string, Item>
  storeById: Map<string, Store>
  logEvent: (itemId: string, type: EventType, qtyBase?: number | null, options?: LogOptions) => Promise<string | null>
  undoEvent: (event: InventoryEvent) => Promise<void>
  /** Adds them all in one database call (all or nothing); names already in the household are skipped. */
  addItems: (items: NewItem[]) => Promise<AddResult>
  /**
   * Saves the changes and, when given, the item's full list of sizes, in one database call.
   * Resolves to null when saved, or to a friendly message saying what went wrong.
   */
  updateItem: (item: Item, patch: ItemPatch, sizes?: SizeDraft[]) => Promise<string | null>
  archiveItem: (itemId: string) => Promise<void>
  setOverride: (itemId: string, action: OverrideAction, qtyPackages?: number | null) => Promise<void>
  clearOverride: (itemId: string) => Promise<void>
  startTrip: (storeId: string | null) => Promise<void>
  stopTrip: () => Promise<void>
  /** Finishes the trip the review was opened for (not whichever trip is open now). */
  finishTrip: (tripId: string, purchases: Purchase[]) => Promise<FinishOutcome>
  addStore: (name: string) => Promise<Store | null>
  refresh: () => Promise<void>
  clearError: () => void
  /** Event logs saved on this phone but not yet on the server (offline). */
  pendingCount: number
}

export interface LogOptions {
  /** When it actually happened (e.g. it ran out yesterday). Defaults to now. */
  occurredAt?: string
  /** For 'lasted' reports: how many days it lasted. */
  durationDays?: number
  source?: 'quick' | 'review' | 'correction'
}

const PAGE = 1000

/**
 * Everything the household screens need, kept in sync across phones with Supabase Realtime.
 * Writes are applied locally first (client-generated ids), then the server copy replaces them.
 */
export function useHouseholdData(client: Client, membership: Membership, userId: string): HouseholdData {
  const householdId = membership.householdId
  const [items, setItems] = useState<Item[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [events, setEvents] = useState<InventoryEvent[]>([])
  const [overrides, setOverrides] = useState<Override[]>([])
  const [trip, setTrip] = useState<Trip | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loadSeq = useRef(0)
  const [pendingCount, setPendingCount] = useState(() => outbox.list(outbox.defaultStorage(), householdId).length)

  const plannedFor = useCallback(
    () => nextShoppingDate(localDateIn(membership.timezone), membership.shoppingDow),
    [membership.timezone, membership.shoppingDow],
  )

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    try {
      const tripIdRes = await client.rpc('ensure_open_trip', { p_household_id: householdId, p_planned_for: plannedFor() })
      if (tripIdRes.error) throw tripIdRes.error
      const tripId = tripIdRes.data as string

      const [itemsRes, storesRes, tripRes, overridesRes] = await Promise.all([
        client
          .from('item')
          .select('id, name, brand, store_id, location, base_unit, tracking_mode, importance, perishable, shelf_life_days, min_on_hand, prior_days_per_package, archived_at, package_size(id, label, base_qty, is_default)')
          .eq('household_id', householdId)
          .order('name'),
        client.from('store').select('id, name, sort').eq('household_id', householdId).is('archived_at', null).order('sort').order('name'),
        client.from('shopping_trip').select('id, planned_for, started_at, started_by, store_id').eq('id', tripId).single(),
        client.from('list_override').select('item_id, action, qty_packages').eq('trip_id', tripId),
      ])
      for (const res of [itemsRes, storesRes, tripRes, overridesRes]) if (res.error) throw res.error

      const allEvents: EventRow[] = []
      for (let from = 0; ; from += PAGE) {
        const page = await client
          .from('inventory_event')
          .select('id, item_id, type, qty_base, duration_days, occurred_at, recorded_at, member_id, voids_event_id')
          .eq('household_id', householdId)
          .order('occurred_at')
          .order('id')
          .range(from, from + PAGE - 1)
        if (page.error) throw page.error
        allEvents.push(...(page.data as EventRow[]))
        if (page.data.length < PAGE) break
      }

      if (seq !== loadSeq.current) return // a newer load superseded this one
      const t = tripRes.data as { id: string; planned_for: string; started_at: string | null; started_by: string | null; store_id: string | null }
      setItems((itemsRes.data as ItemRow[]).map(toItem))
      setStores(storesRes.data as Store[])
      setTrip({ id: t.id, plannedFor: t.planned_for, startedAt: t.started_at, startedBy: t.started_by, storeId: t.store_id })
      setOverrides(
        (overridesRes.data as { item_id: string; action: OverrideAction; qty_packages: number | string | null }[]).map((o) => ({
          itemId: o.item_id,
          action: o.action,
          qtyPackages: o.qty_packages === null ? null : Number(o.qty_packages),
        })),
      )
      // Keep logs still waiting in the outbox visible until the server has them.
      const fetched = allEvents.map(toEvent)
      const have = new Set(fetched.map((e) => e.id))
      const pending = outbox.list(outbox.defaultStorage(), householdId).filter((p) => !have.has(p.row.id))
      setEvents([
        ...fetched,
        ...pending.map((p): InventoryEvent => ({
          id: p.row.id,
          itemId: p.row.item_id,
          type: p.row.type as EventType,
          qtyBase: p.row.qty_base ?? null,
          occurredAt: p.row.occurred_at,
          recordedAt: p.queuedAt,
          memberId: userId,
          voidsEventId: p.row.voids_event_id ?? null,
          durationDays: p.row.duration_days ?? null,
        })),
      ])
      setError(null)
      setReady(true)
      setPendingCount(pending.length)
      if (pending.length > 0) {
        void outbox.flush(client, outbox.defaultStorage(), householdId).then(() => setPendingCount(outbox.list(outbox.defaultStorage(), householdId).length))
      }
    } catch (e) {
      if (seq === loadSeq.current) {
        setError(friendlyError(e))
        setReady(true)
      }
    }
  }, [client, householdId, plannedFor, userId])

  // Initial load + live updates from the other phones (debounced refetch keeps it simple and exact).
  useEffect(() => {
    void load()
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void load(), 300)
    }
    const channel = client.channel(`household-${householdId}`)
    for (const table of ['item', 'package_size', 'inventory_event', 'list_override', 'shopping_trip', 'store']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, schedule)
    }
    channel.subscribe()
    // Push queued logs, then refetch so the server copy takes over.
    const flushThenLoad = () => {
      void outbox.flush(client, outbox.defaultStorage(), householdId).then(() => {
        setPendingCount(outbox.list(outbox.defaultStorage(), householdId).length)
        schedule()
      })
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') flushThenLoad()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', flushThenLoad)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', flushThenLoad)
      void client.removeChannel(channel)
    }
  }, [client, householdId, load])

  // A failed write shows its error and reloads the server copy. The message is also handed back,
  // because the reload clears the banner and a sheet may be covering it.
  const attempt = useCallback(
    async (work: () => Promise<void>): Promise<string | null> => {
      try {
        await work()
        return null
      } catch (e) {
        const message = friendlyError(e)
        setError(message)
        void load()
        return message
      }
    },
    [load],
  )
  const run = useCallback(async (work: () => Promise<void>) => (await attempt(work)) === null, [attempt])

  // Queue first, show it, then try to send; offline rows stay queued (and visible) until a flush lands them.
  const sendQueued = useCallback(
    async (id: string): Promise<boolean> => {
      const res = await outbox.flush(client, outbox.defaultStorage(), householdId)
      setPendingCount(outbox.list(outbox.defaultStorage(), householdId).length)
      if (res.dropped.length > 0) {
        const dropped = new Set(res.dropped.map((d) => d.row.id))
        setEvents((prev) => prev.filter((e) => !dropped.has(e.id)))
        setError(friendlyError(res.dropped[0]?.error))
      }
      return !res.dropped.some((d) => d.row.id === id)
    },
    [client, householdId],
  )

  const logEvent = useCallback(
    async (itemId: string, type: EventType, qtyBase: number | null = null, options: LogOptions = {}) => {
      const now = new Date().toISOString()
      const at = options.occurredAt ?? now
      const event: InventoryEvent = { id: crypto.randomUUID(), itemId, type, qtyBase, occurredAt: at, recordedAt: now, memberId: userId, voidsEventId: null, durationDays: options.durationDays ?? null }
      outbox.enqueue(outbox.defaultStorage(), householdId, {
        id: event.id,
        household_id: householdId,
        item_id: itemId,
        type,
        qty_base: qtyBase,
        duration_days: options.durationDays ?? null,
        occurred_at: at,
        source: options.source ?? 'quick',
      }, now)
      setEvents((prev) => [...prev, event])
      const ok = await sendQueued(event.id)
      return ok ? event.id : null
    },
    [householdId, userId, sendQueued],
  )

  const undoEvent = useCallback(
    async (target: InventoryEvent) => {
      const now = new Date().toISOString()
      const id = crypto.randomUUID()
      outbox.enqueue(outbox.defaultStorage(), householdId, {
        id,
        household_id: householdId,
        item_id: target.itemId,
        type: 'void',
        voids_event_id: target.id,
        occurred_at: now,
        source: 'correction',
      }, now)
      setEvents((prev) => [...prev, { id, itemId: target.itemId, type: 'void', qtyBase: null, occurredAt: now, recordedAt: now, memberId: userId, voidsEventId: target.id }])
      await sendQueued(id)
    },
    [householdId, userId, sendQueued],
  )

  const addItems = useCallback(
    async (newItems: NewItem[]): Promise<AddResult> => {
      let skipped: string[] = []
      const error = await attempt(async () => {
        const { data, error } = await client.rpc('add_items', {
          p_household_id: householdId,
          p_items: newItems.map((n) => ({
            id: n.id ?? crypto.randomUUID(),
            name: n.name.trim(),
            brand: n.brand?.trim() || null,
            store_id: n.storeId,
            location: n.location,
            base_unit: n.baseUnit,
            tracking_mode: n.trackingMode,
            importance: n.importance,
            perishable: n.perishable,
            shelf_life_days: n.shelfLifeDays,
            prior_days_per_package: n.priorDaysPerPackage,
            package_label: n.packageLabel.trim() || 'Pack',
            package_qty: n.packageQty,
            initial: n.initial,
          })),
        })
        if (error) throw error
        skipped = ((data as { skipped?: string[] } | null)?.skipped ?? []).filter((x): x is string => typeof x === 'string')
        await load()
      })
      return { error, skipped: error ? [] : skipped }
    },
    [client, householdId, load, attempt],
  )

  const updateItem = useCallback(
    async (item: Item, patch: ItemPatch, sizes?: SizeDraft[]) =>
      attempt(async () => {
        const row: Record<string, unknown> = {}
        if (patch.name !== undefined) row.name = patch.name.trim()
        if (patch.brand !== undefined) row.brand = patch.brand?.trim() || null
        if (patch.storeId !== undefined) row.store_id = patch.storeId
        if (patch.location !== undefined) row.location = patch.location
        if (patch.baseUnit !== undefined) row.base_unit = patch.baseUnit
        if (patch.trackingMode !== undefined) row.tracking_mode = patch.trackingMode
        if (patch.importance !== undefined) row.importance = patch.importance
        if (patch.perishable !== undefined) row.perishable = patch.perishable
        if (patch.shelfLifeDays !== undefined) row.shelf_life_days = patch.shelfLifeDays
        if (patch.priorDaysPerPackage !== undefined) row.prior_days_per_package = patch.priorDaysPerPackage
        if (patch.minOnHand !== undefined) row.min_on_hand = patch.minOnHand
        // Only the default size changed (no full list given): keep the others as they are.
        const list =
          sizes ??
          (patch.packageLabel !== undefined || patch.packageQty !== undefined
            ? withDefaultSize(item, (patch.packageLabel ?? item.pkg?.label ?? 'Pack').trim() || 'Pack', patch.packageQty ?? item.pkg?.qty ?? 1)
            : null)
        const { error } = await client.rpc('save_item', {
          p_item_id: item.id,
          p_patch: row,
          p_sizes: list?.map((x) => ({ id: x.id, label: x.label.trim() || 'Pack', base_qty: x.qty, is_default: x.isDefault })) ?? null,
          // Only sizes this edit started from may be removed: one someone else added meanwhile stays.
          p_seen_sizes: list ? item.pkgs.map((p) => p.id) : null,
        })
        if (error) throw error
        await load()
      }),
    [client, load, attempt],
  )

  const archiveItem = useCallback(
    async (itemId: string) => {
      setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, archived: true } : i)))
      await run(async () => {
        const { error } = await client.from('item').update({ archived_at: new Date().toISOString() }).eq('id', itemId)
        if (error) throw error
      })
    },
    [client, run],
  )

  const setOverride = useCallback(
    async (itemId: string, action: OverrideAction, qtyPackages: number | null = null) => {
      if (!trip) return
      setOverrides((prev) => [...prev.filter((o) => o.itemId !== itemId), { itemId, action, qtyPackages }])
      await run(async () => {
        const { error } = await client
          .from('list_override')
          .upsert({ household_id: householdId, item_id: itemId, trip_id: trip.id, action, qty_packages: qtyPackages }, { onConflict: 'item_id,trip_id' })
        if (error) throw error
      })
    },
    [client, householdId, trip, run],
  )

  const clearOverride = useCallback(
    async (itemId: string) => {
      if (!trip) return
      setOverrides((prev) => prev.filter((o) => o.itemId !== itemId))
      await run(async () => {
        const { error } = await client.from('list_override').delete().eq('trip_id', trip.id).eq('item_id', itemId)
        if (error) throw error
      })
    },
    [client, trip, run],
  )

  const startTrip = useCallback(
    async (storeId: string | null) => {
      if (!trip) return
      const startedAt = new Date().toISOString()
      // A trip is dated the day it actually happens: a midweek run becomes a top-up, so the
      // usual shopping day still gets its own trip afterwards.
      const today = localDateIn(membership.timezone)
      const kind = today === nextShoppingDate(today, membership.shoppingDow) ? 'main' : 'topup'
      setTrip({ ...trip, startedAt, startedBy: userId, storeId })
      await run(async () => {
        const base = { started_at: startedAt, started_by: userId, store_id: storeId }
        let { error } = await client.from('shopping_trip').update({ ...base, planned_for: today, kind }).eq('id', trip.id)
        if (error?.code === '23505') {
          // Already a trip of that kind today: keep the original date.
          ;({ error } = await client.from('shopping_trip').update(base).eq('id', trip.id))
        }
        if (error) throw error
      })
    },
    [client, trip, userId, membership.timezone, membership.shoppingDow, run],
  )

  const stopTrip = useCallback(async () => {
    if (!trip) return
    setTrip({ ...trip, startedAt: null, startedBy: null })
    await run(async () => {
      const { error } = await client.from('shopping_trip').update({ started_at: null, started_by: null }).eq('id', trip.id)
      if (error) throw error
    })
  }, [client, trip, run])

  const finishTrip = useCallback(
    async (tripId: string, purchases: Purchase[]): Promise<FinishOutcome> => {
      const nextPlanned = nextShoppingDate(addDays(localDateIn(membership.timezone), 1), membership.shoppingDow)
      const rows = purchases.map((p) => ({ id: p.id, item_id: p.itemId, qty_base: p.qtyBase, price_cents: p.priceCents }))
      try {
        const outcome = await finishTripOnce(
          {
            finish: () => client.rpc('finish_trip', { p_trip_id: tripId, p_purchases: rows, p_next_planned_for: nextPlanned }),
            existing: (ids) => client.from('inventory_event').select('id').in('id', ids),
          },
          rows,
        )
        await load()
        return outcome
      } catch {
        // The review sheet shows its own message; refetch so a trip that did finish shows up.
        void load()
        return 'failed'
      }
    },
    [client, membership.timezone, membership.shoppingDow, load],
  )

  const addStore = useCallback(
    async (name: string) => {
      let created: Store | null = null
      await run(async () => {
        const { data, error } = await client.from('store').insert({ household_id: householdId, name: name.trim() }).select('id, name, sort').single()
        if (error) throw error
        created = data as Store
        setStores((prev) => [...prev, data as Store])
      })
      return created
    },
    [client, householdId, run],
  )

  const stock = useMemo(() => foldAll(stockItems(items, membership.peopleCount), events), [items, events, membership.peopleCount])
  // Estimates move with time: recompute predictions every few minutes and when the app comes back.
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setClock(Date.now())
    const id = setInterval(tick, 5 * 60_000)
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  const forecasts = useMemo(() => {
    const today = localDateIn(membership.timezone, new Date(clock))
    const ctx = { nowMs: clock, today, nextTrip: nextShoppingDate(today, membership.shoppingDow), cycleDays: 7 }
    return forecastAll(forecastItems(items, membership.peopleCount), events, ctx)
  }, [items, events, clock, membership.timezone, membership.shoppingDow, membership.peopleCount])
  const list = useMemo(() => deriveList(items, stock, overrides, forecasts), [items, stock, overrides, forecasts])
  const checks = useMemo(() => checkThese(items, forecasts, new Set(list.map((e) => e.itemId))), [items, forecasts, list])
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores])

  return {
    ready,
    error,
    items,
    stores,
    events,
    stock,
    forecasts,
    list,
    checks,
    overrides,
    trip,
    itemById,
    storeById,
    logEvent,
    undoEvent,
    addItems,
    updateItem,
    archiveItem,
    setOverride,
    clearOverride,
    startTrip,
    stopTrip,
    finishTrip,
    addStore,
    refresh: load,
    clearError: () => setError(null),
    pendingCount,
  }
}

/** The item's sizes with the default one changed (or added when it has none). */
function withDefaultSize(item: Item, label: string, qty: number): SizeDraft[] {
  const others = item.pkgs.filter((p) => p.id !== item.pkg?.id).map((p) => ({ id: p.id, label: p.label, qty: p.qty, isDefault: false }))
  return [{ id: item.pkg?.id ?? crypto.randomUUID(), label, qty, isDefault: true }, ...others]
}
