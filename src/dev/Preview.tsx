// Development-only screen previews with sample data, for design review without signing in.
// Loaded from main.tsx only when import.meta.env.DEV, so it never ships in production builds.
import { useState } from 'react'
import { House, Users } from 'lucide-react'
import type { Client } from '../lib/supabase'
import type { Membership } from '../household/api'
import type { MembersState } from '../household/useMembers'
import { LoginScreen } from '../auth/LoginScreen'
import { HouseholdScreen } from '../household/HouseholdScreen'
import { HouseholdSetup } from '../household/HouseholdSetup'
import { TodayScreen } from '../household/TodayScreen'
import { TabBar, type Tab } from '../ui/ios/TabBar'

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

type Key = 'today' | 'household'
const TABS: Tab<Key>[] = [
  { key: 'today', label: 'Today', icon: House },
  { key: 'household', label: 'Household', icon: Users },
]

export function PreviewApp({ screen }: { screen: string }) {
  const [tab, setTab] = useState<Key>(screen === 'household' ? 'household' : 'today')
  if (screen === 'login') return <LoginScreen client={fakeClient(false)} />
  if (screen === 'setup' || screen === 'join') {
    return <HouseholdSetup client={fakeClient(screen === 'join')} onDone={() => undefined} onSignOut={() => undefined} />
  }
  return (
    <>
      {tab === 'today' ? (
        <TodayScreen membership={membership} members={members} onOpenHousehold={() => setTab('household')} />
      ) : (
        <HouseholdScreen client={fakeClient(false)} userId="u1" membership={membership} members={members} onSignOut={() => undefined} />
      )}
      <TabBar tabs={TABS} current={tab} onChange={setTab} />
    </>
  )
}
