// Development-only screen previews with sample data, for design review without signing in.
// Loaded from main.tsx only when import.meta.env.DEV, so it never ships in production builds.
// The sample household is in memory: every action works, nothing is saved.
import { useMemo, useState } from 'react'
import type { Client } from '../lib/supabase'
import type { Membership } from '../household/api'
import type { MembersState } from '../household/useMembers'
import type { HouseholdData, NewItem } from '../data/useHouseholdData'
import { forecastItems, stockItems, type Item, type Override, type Store, type Trip } from '../data/model'
import { foldAll, type InventoryEvent } from '../domain/stock'
import { deriveList } from '../domain/list'
import { checkThese, forecastAll } from '../domain/forecast'
import { localDateIn, nextShoppingDate } from '../domain/schedule'
import { STAPLES } from '../domain/staples'
import { LoginScreen } from '../auth/LoginScreen'
import { LaunchScreen } from '../ui/ios/Screen'
import { LegalPage } from '../legal/LegalPage'
import { PRIVACY, TERMS } from '../legal/documents'
import { WelcomeScreen } from '../welcome/WelcomeScreen'
import { HouseholdSetup } from '../household/HouseholdSetup'
import { MainTabs } from '../MainTabs'

const membership: Membership = {
  householdId: 'preview-home',
  householdName: 'Home',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  shoppingDow: 0,
  peopleCount: 4,
  role: 'owner',
  displayName: 'Sam',
}

const members: MembersState = {
  members: [
    { userId: 'u1', displayName: 'Sam', role: 'owner' },
    { userId: 'u2', displayName: 'Alex', role: 'admin' },
    { userId: 'u3', displayName: 'Jordan', role: 'member' },
  ],
  invites: [{ code: 'K7QH2MXP', expiresAt: '2026-12-17T12:00:00Z' }],
  requests: [{ id: 'r1', displayName: 'Riley', createdAt: '2026-12-10T12:00:00Z' }],
  error: null,
  reload: async () => undefined,
}

function fakeClient(invited: boolean): Client {
  return {
    auth: { signInWithPassword: async () => ({ error: { message: 'Invalid login credentials' } }) },
    rpc: async (name: string) => ({
      data: name === 'my_join_request' ? [] : invited ? [{ household_name: 'Home', invited_by_name: 'Alex' }] : [],
      error: null,
    }),
  } as unknown as Client
}

// Made-up stores and brands, so screenshots never show a real company's name.
const STORES: Store[] = ['Warehouse Club', 'Big Box', 'Corner Market', 'Main Street Grocer', 'Farm Stand'].map((name, i) => ({ id: `s${i}`, name, sort: i * 10 }))

function sampleItems(empty: boolean): Item[] {
  if (empty) return []
  return STAPLES.map((s, i) => ({
    id: s.key,
    name: s.name,
    brand: s.key === 'milk' ? 'Hillside Dairy' : s.key === 'eggs' ? 'Sunny Acres' : s.key === 'bread' ? 'Oven Fresh' : null,
    storeId: s.key === 'milk' || s.key === 'eggs' ? 's0' : i % 2 ? 's2' : null,
    location: s.location,
    baseUnit: s.baseUnit,
    trackingMode: s.trackingMode,
    importance: s.importance,
    perishable: s.perishable,
    shelfLifeDays: s.shelfLifeDays,
    minOnHand: 0,
    priorDaysPerPackage: null,
    archived: false,
    pkg: { id: `p-${s.key}`, label: s.packageLabel, qty: s.packageQty },
    pkgs: [{ id: `p-${s.key}`, label: s.packageLabel, qty: s.packageQty, isDefault: true }],
  }))
}

function sampleEvents(): InventoryEvent[] {
  // Several weeks of believable history, so predictions have something to learn from.
  const DAY = 24
  const at = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
  let n = 0
  const e = (itemId: string, type: InventoryEvent['type'], qtyBase: number | null, h: number, memberId = 'u2', durationDays: number | null = null): InventoryEvent => ({
    id: `${itemId}-${type}-${n++}`,
    itemId,
    type,
    qtyBase,
    occurredAt: at(h),
    recordedAt: at(h),
    memberId,
    voidsEventId: null,
    durationDays,
  })
  const weekly = (itemId: string, qty: number, lastsDays: number, weeks: number, lastBoughtDaysAgo: number) => {
    const out: InventoryEvent[] = []
    for (let w = weeks; w >= 1; w--) {
      const bought = (lastBoughtDaysAgo + w * 7) * DAY
      out.push(e(itemId, 'count', 0, bought + 1), e(itemId, 'purchase', qty, bought), e(itemId, 'empty', null, bought - lastsDays * DAY))
    }
    out.push(e(itemId, 'count', 0, lastBoughtDaysAgo * DAY + 1), e(itemId, 'purchase', qty, lastBoughtDaysAgo * DAY, 'u1'))
    return out
  }
  return [
    ...weekly('milk', 4000, 5, 4, 3.5), // two cartons last about 5 days
    e('eggs', 'count', 12, 9 * DAY),
    e('eggs', 'use', 3, 6 * DAY, 'u1'),
    e('eggs', 'use', 2, 2 * DAY),
    e('butter', 'count', 454, 12 * DAY),
    e('butter', 'lasted', 454, 30 * DAY, 'u1', 16),
    e('cheese', 'count', 400, 2 * DAY),
    ...weekly('bread', 1, 3, 3, 1),
    e('lemons', 'count', 3, 20 * DAY),
    e('apples', 'count', 8, 3 * DAY),
  ]
}

function useFakeData(empty: boolean): HouseholdData {
  const [items, setItems] = useState<Item[]>(() => sampleItems(empty))
  const [stores, setStores] = useState<Store[]>(STORES)
  const [events, setEvents] = useState<InventoryEvent[]>(() => (empty ? [] : sampleEvents()))
  const [overrides, setOverrides] = useState<Override[]>([])
  const [trip, setTrip] = useState<Trip>({ id: 'trip-1', plannedFor: '2026-10-25', startedAt: null, startedBy: null, storeId: null })

  const stock = useMemo(() => foldAll(stockItems(items, membership.peopleCount), events), [items, events])
  const forecasts = useMemo(() => {
    const today = localDateIn(membership.timezone)
    return forecastAll(forecastItems(items, membership.peopleCount), events, { nowMs: Date.now(), today, nextTrip: nextShoppingDate(today, membership.shoppingDow), cycleDays: 7 })
  }, [items, events])
  const list = useMemo(() => deriveList(items, stock, overrides, forecasts), [items, stock, overrides, forecasts])
  const checks = useMemo(() => checkThese(items, forecasts, new Set(list.map((x) => x.itemId))), [items, forecasts, list])
  const now = () => new Date().toISOString()
  const push = (itemId: string, type: InventoryEvent['type'], qtyBase: number | null, voidsEventId: string | null = null, at?: string, durationDays: number | null = null) => {
    const id = crypto.randomUUID()
    setEvents((prev) => [...prev, { id, itemId, type, qtyBase, occurredAt: at ?? now(), recordedAt: now(), memberId: 'u1', voidsEventId, durationDays }])
    return id
  }

  return {
    ready: true,
    error: null,
    items,
    stores,
    events,
    stock,
    forecasts,
    list,
    checks,
    overrides,
    trip,
    itemById: new Map(items.map((i) => [i.id, i])),
    storeById: new Map(stores.map((s) => [s.id, s])),
    logEvent: async (itemId, type, qty = null, options = {}) => push(itemId, type, qty, null, options.occurredAt, options.durationDays ?? null),
    undoEvent: async (e) => void push(e.itemId, 'void', null, e.id),
    addItems: async (n: NewItem[]) => {
      // Like the database: names the household already has are skipped.
      const have = new Set(items.filter((i) => !i.archived).map((i) => i.name.trim().toLowerCase()))
      const skipped: string[] = []
      const fresh = n.filter((x) => {
        const key = x.name.trim().toLowerCase()
        if (have.has(key)) return skipped.push(x.name.trim()) === 0
        have.add(key)
        return true
      })
      const added = fresh.map((x) => ({ ...x, id: x.id ?? crypto.randomUUID() }))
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
          priorDaysPerPackage: x.priorDaysPerPackage,
          archived: false,
          pkg: { id: `p-${x.id}`, label: x.packageLabel, qty: x.packageQty },
          pkgs: [{ id: `p-${x.id}`, label: x.packageLabel, qty: x.packageQty, isDefault: true }],
        })),
      ])
      for (const x of added) {
        if (x.initial === 'have') push(x.id, 'count', x.packageQty)
        if (x.initial === 'out') push(x.id, 'empty', null)
        if (x.initial === 'low') push(x.id, 'low', null)
      }
      return { error: null, skipped }
    },
    updateItem: async (item, patch, sizes) => {
      setItems((prev) =>
        prev.map((i) => {
          if (i.id !== item.id) return i
          const pkgs = sizes ?? [{ id: i.pkg?.id ?? 'p', label: patch.packageLabel ?? i.pkg?.label ?? 'Pack', qty: patch.packageQty ?? i.pkg?.qty ?? 1, isDefault: true }]
          const def = pkgs.find((p) => p.isDefault) ?? pkgs[0]!
          return { ...i, ...patch, id: i.id, brand: patch.brand ?? i.brand, pkg: { id: def.id, label: def.label, qty: def.qty }, pkgs }
        }),
      )
      return null
    },
    archiveItem: async (id) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, archived: true } : i))),
    setOverride: async (itemId, action, qtyPackages = null) =>
      setOverrides((prev) => [...prev.filter((o) => o.itemId !== itemId), { itemId, action, qtyPackages }]),
    clearOverride: async (itemId) => setOverrides((prev) => prev.filter((o) => o.itemId !== itemId)),
    startTrip: async (storeId) => setTrip((t) => ({ ...t, startedAt: now(), startedBy: 'u1', storeId })),
    stopTrip: async () => setTrip((t) => ({ ...t, startedAt: null })),
    finishTrip: async (_tripId, purchases) => {
      for (const p of purchases) push(p.itemId, 'purchase', p.qtyBase)
      setOverrides([])
      setTrip({ id: crypto.randomUUID(), plannedFor: '2026-11-01', startedAt: null, startedBy: null, storeId: null })
      return 'ok'
    },
    addStore: async (name) => {
      const s = { id: crypto.randomUUID(), name, sort: 999 }
      setStores((prev) => [...prev, s])
      return s
    },
    refresh: async () => undefined,
    clearError: () => undefined,
    pendingCount: 0,
  }
}

function PreviewTabs({ empty }: { empty: boolean }) {
  const data = useFakeData(empty)
  return <MainTabs client={fakeClient(false)} userId="u1" membership={membership} members={members} data={data} onSignOut={() => undefined} />
}

export function PreviewApp({ screen }: { screen: string }) {
  if (screen === 'launch') return <LaunchScreen still={new URLSearchParams(window.location.search).has('still')} />
  if (screen === 'login') return <LoginScreen client={fakeClient(false)} />
  if (screen === 'signup') return <LoginScreen client={fakeClient(false)} initialMode="signup" onBack={() => undefined} />
  if (screen === 'welcome' || screen === 'invited') return <WelcomeScreen invited={screen === 'invited'} onCreate={() => undefined} onSignIn={() => undefined} />
  if (screen === 'privacy') return <LegalPage doc={PRIVACY} />
  if (screen === 'terms') return <LegalPage doc={TERMS} />
  if (screen === 'setup' || screen === 'join') {
    return <HouseholdSetup client={fakeClient(screen === 'join')} inviteCode={screen === 'join' ? 'K7QH2MXP' : undefined} onDone={() => undefined} onSignOut={() => undefined} />
  }
  // ?preview=app (sample pantry) or ?preview=empty (first run); pick a tab with #list, #pantry…
  return <PreviewTabs empty={screen === 'empty'} />
}
