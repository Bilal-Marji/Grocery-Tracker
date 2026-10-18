// Development-only screen previews with sample data, for design review without signing in.
// Loaded from main.tsx only when import.meta.env.DEV, so it never ships in production builds.
// The sample household is in memory: every action works, nothing is saved.
import { useMemo, useState } from 'react'
import type { Client } from '../lib/supabase'
import type { Membership } from '../household/api'
import type { MembersState } from '../household/useMembers'
import type { HouseholdData, NewItem } from '../data/useHouseholdData'
import { stockItems, type Item, type Override, type Store, type Trip } from '../data/model'
import { foldAll, type InventoryEvent } from '../domain/stock'
import { deriveList } from '../domain/list'
import { STAPLES } from '../domain/staples'
import { LoginScreen } from '../auth/LoginScreen'
import { HouseholdSetup } from '../household/HouseholdSetup'
import { MainTabs } from '../MainTabs'

const membership: Membership = {
  householdId: 'preview-home',
  householdName: 'Home',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  shoppingDow: 0,
  peopleCount: 4,
  role: 'owner',
  displayName: 'Bilal',
}

const members: MembersState = {
  members: [
    { userId: 'u1', displayName: 'Bilal', role: 'owner' },
    { userId: 'u2', displayName: 'Alex', role: 'member' },
  ],
  invites: ['sam@example.com'],
  error: null,
  reload: async () => undefined,
}

function fakeClient(invited: boolean): Client {
  return {
    auth: { signInWithPassword: async () => ({ error: { message: 'Invalid login credentials' } }) },
    rpc: async () => ({
      data: invited ? [{ household_id: 'preview-home', household_name: 'Home', invited_by_name: 'Bilal' }] : [],
      error: null,
    }),
  } as unknown as Client
}

const STORES: Store[] = ['Costco', 'Walmart', 'Metro', "Longo's", 'Real Canadian Superstore'].map((name, i) => ({ id: `s${i}`, name, sort: i * 10 }))

function sampleItems(empty: boolean): Item[] {
  if (empty) return []
  return STAPLES.map((s, i) => ({
    id: s.key,
    name: s.name,
    brand: s.key === 'milk' ? 'Natrel' : s.key === 'eggs' ? 'Burnbrae Farms' : s.key === 'bread' ? "Dempster's" : null,
    storeId: s.key === 'milk' || s.key === 'eggs' ? 's0' : i % 2 ? 's2' : null,
    location: s.location,
    baseUnit: s.baseUnit,
    trackingMode: s.trackingMode,
    importance: s.importance,
    perishable: s.perishable,
    shelfLifeDays: s.shelfLifeDays,
    minOnHand: 0,
    archived: false,
    pkg: { id: `p-${s.key}`, label: s.packageLabel, qty: s.packageQty },
  }))
}

function sampleEvents(): InventoryEvent[] {
  const at = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
  const e = (itemId: string, type: InventoryEvent['type'], qtyBase: number | null, h: number, memberId = 'u2'): InventoryEvent => ({
    id: `${itemId}-${type}-${h}`,
    itemId,
    type,
    qtyBase,
    occurredAt: at(h),
    recordedAt: at(h),
    memberId,
    voidsEventId: null,
  })
  return [
    e('milk', 'count', 2000, 90),
    e('milk', 'empty', null, 3),
    e('eggs', 'count', 12, 90),
    e('eggs', 'use', 4, 30, 'u1'),
    e('eggs', 'low', null, 5),
    e('butter', 'count', 454, 90),
    e('cheese', 'count', 400, 90),
    e('bread', 'count', 1, 48),
    e('bread', 'low', null, 2, 'u1'),
    e('lemons', 'count', 3, 90),
    e('bananas', 'count', 6, 40),
    e('apples', 'count', 8, 90),
  ]
}

function useFakeData(empty: boolean): HouseholdData {
  const [items, setItems] = useState<Item[]>(() => sampleItems(empty))
  const [stores, setStores] = useState<Store[]>(STORES)
  const [events, setEvents] = useState<InventoryEvent[]>(() => (empty ? [] : sampleEvents()))
  const [overrides, setOverrides] = useState<Override[]>([])
  const [trip, setTrip] = useState<Trip>({ id: 'trip-1', plannedFor: '2026-10-25', startedAt: null, startedBy: null, storeId: null })

  const stock = useMemo(() => foldAll(stockItems(items, membership.peopleCount), events), [items, events])
  const list = useMemo(() => deriveList(items, stock, overrides), [items, stock, overrides])
  const now = () => new Date().toISOString()
  const push = (itemId: string, type: InventoryEvent['type'], qtyBase: number | null, voidsEventId: string | null = null) => {
    const id = crypto.randomUUID()
    setEvents((prev) => [...prev, { id, itemId, type, qtyBase, occurredAt: now(), recordedAt: now(), memberId: 'u1', voidsEventId }])
    return id
  }

  return {
    ready: true,
    error: null,
    items,
    stores,
    events,
    stock,
    list,
    overrides,
    trip,
    itemById: new Map(items.map((i) => [i.id, i])),
    storeById: new Map(stores.map((s) => [s.id, s])),
    logEvent: async (itemId, type, qty = null) => push(itemId, type, qty),
    undoEvent: async (e) => void push(e.itemId, 'void', null, e.id),
    addItems: async (n: NewItem[]) => {
      const added = n.map((x) => ({ ...x, id: crypto.randomUUID() }))
      setItems((prev) => [
        ...prev,
        ...added.map((x) => ({
          id: x.id,
          name: x.name,
          brand: x.brand,
          storeId: x.storeId,
          location: x.location,
          baseUnit: x.baseUnit,
          trackingMode: x.trackingMode,
          importance: x.importance,
          perishable: x.perishable,
          shelfLifeDays: x.shelfLifeDays,
          minOnHand: 0,
          archived: false,
          pkg: { id: `p-${x.id}`, label: x.packageLabel, qty: x.packageQty },
        })),
      ])
      for (const x of added) {
        if (x.initial === 'have') push(x.id, 'count', x.packageQty)
        if (x.initial === 'out') push(x.id, 'empty', null)
        if (x.initial === 'low') push(x.id, 'low', null)
      }
      return true
    },
    updateItem: async (item, patch) =>
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? { ...i, ...patch, brand: patch.brand ?? i.brand, pkg: { id: i.pkg?.id ?? 'p', label: patch.packageLabel ?? i.pkg?.label ?? 'Pack', qty: patch.packageQty ?? i.pkg?.qty ?? 1 } }
            : i,
        ),
      ),
    archiveItem: async (id) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, archived: true } : i))),
    setOverride: async (itemId, action, qtyPackages = null) =>
      setOverrides((prev) => [...prev.filter((o) => o.itemId !== itemId), { itemId, action, qtyPackages }]),
    clearOverride: async (itemId) => setOverrides((prev) => prev.filter((o) => o.itemId !== itemId)),
    startTrip: async (storeId) => setTrip((t) => ({ ...t, startedAt: now(), startedBy: 'u1', storeId })),
    stopTrip: async () => setTrip((t) => ({ ...t, startedAt: null })),
    finishTrip: async (purchases) => {
      for (const p of purchases) push(p.itemId, 'purchase', p.qtyBase)
      setOverrides([])
      setTrip({ id: crypto.randomUUID(), plannedFor: '2026-11-01', startedAt: null, startedBy: null, storeId: null })
      return true
    },
    addStore: async (name) => {
      const s = { id: crypto.randomUUID(), name, sort: 999 }
      setStores((prev) => [...prev, s])
      return s
    },
    refresh: async () => undefined,
    clearError: () => undefined,
  }
}

function PreviewTabs({ empty }: { empty: boolean }) {
  const data = useFakeData(empty)
  return <MainTabs client={fakeClient(false)} userId="u1" membership={membership} members={members} data={data} onSignOut={() => undefined} />
}

export function PreviewApp({ screen }: { screen: string }) {
  if (screen === 'login') return <LoginScreen client={fakeClient(false)} />
  if (screen === 'setup' || screen === 'join') {
    return <HouseholdSetup client={fakeClient(screen === 'join')} onDone={() => undefined} onSignOut={() => undefined} />
  }
  // ?preview=app (sample pantry) or ?preview=empty (first run); pick a tab with #list, #pantry…
  return <PreviewTabs empty={screen === 'empty'} />
}
