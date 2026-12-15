import { useEffect, useMemo, useRef, useState } from 'react'
import { House, ListChecks, Refrigerator, Users } from 'lucide-react'
import type { Client } from './lib/supabase'
import { reducesMotion } from './lib/motion'
import type { HouseholdData } from './data/useHouseholdData'
import type { Item } from './data/model'
import type { Membership } from './household/api'
import type { MembersState } from './household/useMembers'
import { HouseholdScreen } from './household/HouseholdScreen'
import { TodayScreen } from './household/TodayScreen'
import { ListScreen } from './list/ListScreen'
import { ReviewTripSheet, StartTripSheet } from './list/TripSheets'
import { useTripTicks } from './list/useTripTicks'
import { ItemFormSheet } from './pantry/ItemFormSheet'
import { ItemSheet } from './pantry/ItemSheet'
import { usePrices } from './data/usePrices'
import { skippedMessage } from './domain/format'
import { PantryScreen } from './pantry/PantryScreen'
import { StaplesSheet } from './pantry/StaplesSheet'
import { Toast } from './ui/ios/Controls'
import { TabBar, type Tab } from './ui/ios/TabBar'
import { TabPager } from './ui/ios/TabPager'

export type TabKey = 'today' | 'list' | 'pantry' | 'household'

const TABS: Tab<TabKey>[] = [
  { key: 'today', label: 'Today', icon: House },
  { key: 'list', label: 'List', icon: ListChecks },
  { key: 'pantry', label: 'Pantry', icon: Refrigerator },
  { key: 'household', label: 'Household', icon: Users },
]

const TAB_KEYS = TABS.map((t) => t.key)

/** Tiny "waiting to sync" note, shown only while offline with queued logs. */
function SyncStatus({ pending }: { pending: number }) {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  if (online || pending <= 0) return null
  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        top: 'calc(env(safe-area-inset-top, 0px) + 6px)',
        zIndex: 50,
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: 12,
        background: 'var(--ios-surface)',
        boxShadow: 'var(--ios-shadow)',
        pointerEvents: 'none',
      }}
    >
      {pending === 1 ? '1 change waiting to sync' : `${pending} changes waiting to sync`}
    </div>
  )
}

function tabFromHash(): TabKey {
  const hash = window.location.hash.slice(1)
  return TABS.some((t) => t.key === hash) ? (hash as TabKey) : 'today'
}

/** The signed-in app: four tabs plus the sheets they share. */
export function MainTabs({
  client,
  userId,
  membership,
  members,
  data,
  onSignOut,
  onMembershipChanged,
}: {
  client: Client
  userId: string
  membership: Membership
  members: MembersState
  data: HouseholdData
  onSignOut: () => void
  /** Reload the signed-in user's membership after household or account changes. */
  onMembershipChanged?: () => void
}) {
  const [tab, setTab] = useState<TabKey>(tabFromHash)
  const [openItem, setOpenItem] = useState<Item | null>(null)
  const [formItem, setFormItem] = useState<Item | 'new' | null>(null)
  const [staples, setStaples] = useState(false)
  const [startTrip, setStartTrip] = useState(false)
  const [review, setReview] = useState(false)
  const [toast, setToast] = useState<{ id: number; message: string; undo?: () => void }>({ id: 0, message: '' })
  const ticks = useTripTicks(data.trip?.id ?? null)
  const allPrices = usePrices(client, membership.householdId, data.events.length)
  const prices = useMemo(() => {
    const voided = new Set(data.events.filter((e) => e.type === 'void' && e.voidsEventId).map((e) => e.voidsEventId))
    return allPrices.filter((p) => !p.eventId || !voided.has(p.eventId))
  }, [allPrices, data.events])
  const latest = useRef(data)
  latest.current = data

  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const pages = useRef(new Map<TabKey, HTMLDivElement>())
  const select = (next: TabKey) => {
    if (next === tab) {
      // iOS: tapping the current tab scrolls to top (in one jump with Reduce Motion on).
      pages.current.get(next)?.scrollTo({ top: 0, behavior: reducesMotion() ? 'auto' : 'smooth' })
      return
    }
    window.history.replaceState(null, '', next === 'today' ? '#' : `#${next}`)
    setTab(next)
  }

  const showToast = (message: string, undo?: () => void) => setToast((t) => ({ id: t.id + 1, message, undo }))
  // One action can log several events (e.g. a count plus a low flag): Undo takes them all back.
  const onLogged = (message: string, eventId: string | null | (string | null)[]) => {
    const ids = (Array.isArray(eventId) ? eventId : [eventId]).filter((id): id is string => id !== null)
    if (!ids.length) return
    showToast(message, () => {
      for (const id of ids) {
        const event = latest.current.events.find((e) => e.id === id)
        if (event) void latest.current.undoEvent(event)
      }
    })
  }

  const tabs = TABS.map((t) => (t.key === 'list' ? { ...t, badge: data.list.length } : t))

  const renderTab = (key: TabKey) => {
    switch (key) {
      case 'today':
        return (
          <TodayScreen
            membership={membership}
            members={members}
            data={data}
            tickedCount={data.list.filter((e) => ticks.ticked.has(e.itemId)).length}
            onOpenHousehold={() => select('household')}
            onOpenList={() => select('list')}
            onOpenPantry={() => select('pantry')}
            onStartTrip={() => setStartTrip(true)}
            onOpenItem={setOpenItem}
            onLogged={onLogged}
          />
        )
      case 'list':
        return (
          <ListScreen
            data={data}
            ticked={ticks.ticked}
            onToggle={ticks.toggle}
            onStartTrip={() => setStartTrip(true)}
            onReview={() => setReview(true)}
            onNewItem={() => setFormItem('new')}
            onOpenItem={setOpenItem}
            onLogged={onLogged}
          />
        )
      case 'pantry':
        return (
          <PantryScreen
            data={data}
            onOpenItem={setOpenItem}
            onAddItem={() => setFormItem('new')}
            onSetUpStaples={() => setStaples(true)}
            onLogged={onLogged}
          />
        )
      case 'household':
        return <HouseholdScreen client={client} userId={userId} membership={membership} members={members} onSignOut={onSignOut} onMembershipChanged={onMembershipChanged} />
    }
  }

  return (
    <>
      <TabPager
        keys={TAB_KEYS}
        current={tab}
        onChange={select}
        render={renderTab}
        pageRef={(key, el) => {
          if (el) pages.current.set(key, el)
          else pages.current.delete(key)
        }}
      />

      <TabBar tabs={tabs} current={tab} onChange={select} />
      <SyncStatus pending={data.pendingCount} />

      <ItemSheet
        item={openItem}
        data={data}
        members={members.members ?? []}
        userId={userId}
        peopleCount={membership.peopleCount}
        prices={prices}
        onClose={() => setOpenItem(null)}
        onEdit={(item) => {
          setOpenItem(null)
          setFormItem(item)
        }}
        onLogged={onLogged}
      />
      <ItemFormSheet
        open={formItem !== null}
        item={formItem === 'new' ? null : formItem}
        stores={data.stores}
        onClose={() => setFormItem(null)}
        onAddStore={data.addStore}
        peopleCount={membership.peopleCount}
        onSave={async (value, sizes) => {
          if (formItem === 'new' || formItem === null) {
            const { error, skipped } = await data.addItems([value])
            if (error) return error
            if (skipped.length) return `You already have ${value.name.trim()}. Pick another name, or edit that one.`
            showToast(`${value.name} added`)
            return null
          }
          return data.updateItem(formItem, value, sizes)
        }}
      />
      <StaplesSheet
        open={staples}
        onClose={() => setStaples(false)}
        onAdd={async (items) => {
          const { error, skipped } = await data.addItems(items)
          if (!error && skipped.length) showToast(skippedMessage(items.length - skipped.length, skipped))
          return error
        }}
        peopleCount={membership.peopleCount}
      />
      <StartTripSheet
        open={startTrip}
        data={data}
        onClose={() => setStartTrip(false)}
        onStarted={() => select('list')}
      />
      <ReviewTripSheet
        open={review}
        data={data}
        ticked={ticks.ticked}
        prices={prices}
        onClose={() => setReview(false)}
        onFinished={(count) => {
          setReview(false)
          ticks.clear()
          showToast(count ? `Pantry updated with ${count} item${count === 1 ? '' : 's'}` : 'Trip finished')
        }}
      />
      <Toast id={toast.id} message={toast.message} action={toast.undo ? 'Undo' : undefined} onAction={toast.undo} />
    </>
  )
}
