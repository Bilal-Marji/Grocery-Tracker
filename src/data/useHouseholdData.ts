import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { addDays, localDateIn, nextShoppingDate } from '../domain/schedule'
import { foldAll, type EventType, type InventoryEvent, type StockState } from '../domain/stock'
import { deriveList, type ListEntry, type OverrideAction } from '../domain/list'
import type { BaseUnit, Importance, Location, TrackingMode } from '../domain/staples'
import type { Membership } from '../household/api'
import { stockItems, toEvent, toItem, type EventRow, type Item, type ItemRow, type Override, type Store, type Trip } from './model'

export interface NewItem {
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
  /** Starting state: how much is in the house right now. */
  initial: 'have' | 'low' | 'out' | 'unknown'
}

export type ItemPatch = Partial<Omit<NewItem, 'initial'>>

export interface Purchase {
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
  list: ListEntry[]
  overrides: Override[]
  trip: Trip | null
  itemById: Map<string, Item>
  storeById: Map<string, Store>
  logEvent: (itemId: string, type: EventType, qtyBase?: number | null) => Promise<string | null>
  undoEvent: (event: InventoryEvent) => Promise<void>
  addItems: (items: NewItem[]) => Promise<boolean>
  updateItem: (item: Item, patch: ItemPatch) => Promise<void>
  archiveItem: (itemId: string) => Promise<void>
  setOverride: (itemId: string, action: OverrideAction, qtyPackages?: number | null) => Promise<void>
  clearOverride: (itemId: string) => Promise<void>
  startTrip: (storeId: string | null) => Promise<void>
  stopTrip: () => Promise<void>
  finishTrip: (purchases: Purchase[]) => Promise<boolean>
  addStore: (name: string) => Promise<Store | null>
  refresh: () => Promise<void>
  clearError: () => void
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
          .select('id, name, brand, store_id, location, base_unit, tracking_mode, importance, perishable, shelf_life_days, min_on_hand, archived_at, package_size(id, label, base_qty, is_default)')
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
          .select('id, item_id, type, qty_base, occurred_at, recorded_at, member_id, voids_event_id')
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
      setEvents(allEvents.map(toEvent))
      setError(null)
      setReady(true)
    } catch (e) {
      if (seq === loadSeq.current) {
        setError(friendlyError(e))
        setReady(true)
      }
    }
  }, [client, householdId, plannedFor])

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
    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      void client.removeChannel(channel)
    }
  }, [client, householdId, load])

  const run = useCallback(
    async (work: () => Promise<void>): Promise<boolean> => {
      try {
        await work()
        return true
      } catch (e) {
        setError(friendlyError(e))
        void load()
        return false
      }
    },
    [load],
  )

  const logEvent = useCallback(
    async (itemId: string, type: EventType, qtyBase: number | null = null) => {
      const now = new Date().toISOString()
      const event: InventoryEvent = { id: crypto.randomUUID(), itemId, type, qtyBase, occurredAt: now, recordedAt: now, memberId: userId, voidsEventId: null }
      setEvents((prev) => [...prev, event])
      let ok = true
      await run(async () => {
        const { error } = await client.from('inventory_event').insert({
          id: event.id,
          household_id: householdId,
          item_id: itemId,
          type,
          qty_base: qtyBase,
          occurred_at: now,
          source: 'quick',
        })
        if (error) {
          ok = false
          throw error
        }
      })
      return ok ? event.id : null
    },
    [client, householdId, userId, run],
  )

  const undoEvent = useCallback(
    async (target: InventoryEvent) => {
      const now = new Date().toISOString()
      const id = crypto.randomUUID()
      setEvents((prev) => [...prev, { id, itemId: target.itemId, type: 'void', qtyBase: null, occurredAt: now, recordedAt: now, memberId: userId, voidsEventId: target.id }])
      await run(async () => {
        const { error } = await client.from('inventory_event').insert({
          id,
          household_id: householdId,
          item_id: target.itemId,
          type: 'void',
          voids_event_id: target.id,
          occurred_at: now,
          source: 'correction',
        })
        if (error) throw error
      })
    },
    [client, householdId, userId, run],
  )

  const addItems = useCallback(
    async (newItems: NewItem[]) =>
      run(async () => {
        const now = new Date().toISOString()
        const rows = newItems.map((n) => ({ id: crypto.randomUUID(), n }))
        const itemsRes = await client.from('item').insert(
          rows.map(({ id, n }) => ({
            id,
            household_id: householdId,
            name: n.name.trim(),
            brand: n.brand?.trim() || null,
            store_id: n.storeId,
            location: n.location,
            base_unit: n.baseUnit,
            tracking_mode: n.trackingMode,
            importance: n.importance,
            perishable: n.perishable,
            shelf_life_days: n.shelfLifeDays,
          })),
        )
        if (itemsRes.error) throw itemsRes.error
        const pkgRes = await client.from('package_size').insert(
          rows.map(({ id, n }) => ({ household_id: householdId, item_id: id, label: n.packageLabel.trim() || 'Pack', base_qty: n.packageQty, is_default: true })),
        )
        if (pkgRes.error) throw pkgRes.error
        const initial = rows.flatMap(({ id, n }) => {
          const base = { household_id: householdId, item_id: id, occurred_at: now, source: 'setup' }
          if (n.initial === 'have') return [{ ...base, id: crypto.randomUUID(), type: 'count', qty_base: n.packageQty }]
          if (n.initial === 'out') return [{ ...base, id: crypto.randomUUID(), type: 'empty' }]
          if (n.initial === 'low') return [{ ...base, id: crypto.randomUUID(), type: 'low' }]
          return []
        })
        if (initial.length) {
          const evRes = await client.from('inventory_event').insert(initial)
          if (evRes.error) throw evRes.error
        }
        await load()
      }),
    [client, householdId, load, run],
  )

  const updateItem = useCallback(
    async (item: Item, patch: ItemPatch) => {
      await run(async () => {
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
        if (Object.keys(row).length) {
          const { error } = await client.from('item').update(row).eq('id', item.id)
          if (error) throw error
        }
        if (patch.packageLabel !== undefined || patch.packageQty !== undefined) {
          const label = (patch.packageLabel ?? item.pkg?.label ?? 'Pack').trim() || 'Pack'
          const qty = patch.packageQty ?? item.pkg?.qty ?? 1
          const { error } = item.pkg
            ? await client.from('package_size').update({ label, base_qty: qty }).eq('id', item.pkg.id)
            : await client.from('package_size').insert({ household_id: householdId, item_id: item.id, label, base_qty: qty, is_default: true })
          if (error) throw error
        }
        await load()
      })
    },
    [client, householdId, load, run],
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
    async (purchases: Purchase[]) => {
      if (!trip) return false
      return run(async () => {
        const nextPlanned = nextShoppingDate(addDays(localDateIn(membership.timezone), 1), membership.shoppingDow)
        const { error } = await client.rpc('finish_trip', {
          p_trip_id: trip.id,
          p_purchases: purchases.map((p) => ({ id: crypto.randomUUID(), item_id: p.itemId, qty_base: p.qtyBase, price_cents: p.priceCents })),
          p_next_planned_for: nextPlanned,
        })
        if (error) throw error
        await load()
      })
    },
    [client, trip, membership.timezone, membership.shoppingDow, load, run],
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
  const list = useMemo(() => deriveList(items, stock, overrides), [items, stock, overrides])
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores])

  return {
    ready,
    error,
    items,
    stores,
    events,
    stock,
    list,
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
  }
}
