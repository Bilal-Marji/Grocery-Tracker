import { useCallback, useEffect, useState } from 'react'
import { House, Users } from 'lucide-react'
import { supabase, type Client } from './lib/supabase'
import { friendlyError } from './lib/errors'
import { useSession } from './auth/useSession'
import { LoginScreen } from './auth/LoginScreen'
import { fetchMembership, type Membership } from './household/api'
import { HouseholdSetup } from './household/HouseholdSetup'
import { HouseholdScreen } from './household/HouseholdScreen'
import { TodayScreen } from './household/TodayScreen'
import { useMembers } from './household/useMembers'
import { Button } from './ui/ios/Button'
import { CenteredScreen, LaunchScreen } from './ui/ios/Screen'
import { TabBar, type Tab } from './ui/ios/TabBar'

export default function App() {
  if (!supabase) {
    return (
      <CenteredScreen>
        This build is missing its Supabase settings. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild.
      </CenteredScreen>
    )
  }
  return <AuthGate client={supabase} />
}

function AuthGate({ client }: { client: Client }) {
  const session = useSession(client)
  if (session === undefined) return <LaunchScreen />
  if (session === null) return <LoginScreen client={client} />
  return <HouseholdGate key={session.user.id} client={client} userId={session.user.id} />
}

type MembershipState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; membership: Membership | null }

function HouseholdGate({ client, userId }: { client: Client; userId: string }) {
  const [state, setState] = useState<MembershipState>({ status: 'loading' })

  const load = useCallback(() => {
    setState({ status: 'loading' })
    fetchMembership(client, userId)
      .then((membership) => setState({ status: 'ready', membership }))
      .catch((e: unknown) => setState({ status: 'error', message: friendlyError(e) }))
  }, [client, userId])

  useEffect(load, [load])

  const signOut = () => void client.auth.signOut()

  if (state.status === 'loading') return <LaunchScreen />
  if (state.status === 'error') {
    return (
      <CenteredScreen>
        <div className="flex w-full max-w-xs flex-col items-center gap-5">
          <p>{state.message}</p>
          <Button variant="tinted" onClick={load}>
            Try Again
          </Button>
        </div>
      </CenteredScreen>
    )
  }
  if (!state.membership) return <HouseholdSetup client={client} onDone={load} onSignOut={signOut} />
  return <MainTabs client={client} userId={userId} membership={state.membership} onSignOut={signOut} />
}

type TabKey = 'today' | 'household'

const TABS: Tab<TabKey>[] = [
  { key: 'today', label: 'Today', icon: House },
  { key: 'household', label: 'Household', icon: Users },
]

function tabFromHash(): TabKey {
  return window.location.hash === '#household' ? 'household' : 'today'
}

function MainTabs({ client, userId, membership, onSignOut }: { client: Client; userId: string; membership: Membership; onSignOut: () => void }) {
  const [tab, setTab] = useState<TabKey>(tabFromHash)
  const members = useMembers(client, membership)

  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const select = (next: TabKey) => {
    if (next === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' }) // iOS: tapping the current tab scrolls to top
      return
    }
    window.history.replaceState(null, '', next === 'today' ? '#' : `#${next}`)
    setTab(next)
    window.scrollTo({ top: 0 })
  }

  return (
    <>
      {tab === 'today' ? (
        <TodayScreen membership={membership} members={members} onOpenHousehold={() => select('household')} />
      ) : (
        <HouseholdScreen client={client} userId={userId} membership={membership} members={members} onSignOut={onSignOut} />
      )}
      <TabBar tabs={TABS} current={tab} onChange={select} />
    </>
  )
}
