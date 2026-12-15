import { useCallback, useEffect, useState } from 'react'
import { supabase, type Client } from './lib/supabase'
import { friendlyError } from './lib/errors'
import { useSession } from './auth/useSession'
import { LoginScreen } from './auth/LoginScreen'
import { useHouseholdData } from './data/useHouseholdData'
import { fetchMembership, type Membership } from './household/api'
import { HouseholdSetup } from './household/HouseholdSetup'
import { pendingInviteCode, rememberInviteFromPath } from './household/inviteLink'
import { LegalPage } from './legal/LegalPage'
import { PRIVACY, TERMS } from './legal/documents'
import { pageFor } from './lib/pages'
import { WelcomeScreen } from './welcome/WelcomeScreen'
import { useMembers } from './household/useMembers'
import { MainTabs } from './MainTabs'
import { Button } from './ui/ios/Button'
import { CenteredScreen, LaunchScreen } from './ui/ios/Screen'

export default function App() {
  // Privacy and Terms open by address, signed in or not, and need no account or connection.
  const page = pageFor(window.location.pathname)
  if (page === 'privacy') return <LegalPage doc={PRIVACY} />
  if (page === 'terms') return <LegalPage doc={TERMS} />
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
  useEffect(() => {
    if (session) document.title = 'Groceries'
  }, [session])
  if (session === undefined) return <LaunchScreen />
  if (session === null) {
    rememberInviteFromPath()
    return <SignedOut client={client} />
  }
  return <HouseholdGate key={session.user.id} client={client} userId={session.user.id} />
}

/** Signed out: the welcome page first, then sign in or create an account (and back again). */
function SignedOut({ client }: { client: Client }) {
  const [screen, setScreen] = useState<'welcome' | 'signin' | 'signup'>('welcome')
  if (screen === 'welcome') {
    return <WelcomeScreen invited={pendingInviteCode() !== null} onCreate={() => setScreen('signup')} onSignIn={() => setScreen('signin')} />
  }
  return <LoginScreen key={screen} client={client} initialMode={screen} onBack={() => setScreen('welcome')} />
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

  // Quiet re-fetch after settings or membership changes: no launch screen flash.
  const refresh = useCallback(() => {
    fetchMembership(client, userId)
      .then((membership) => setState({ status: 'ready', membership }))
      .catch((e: unknown) => setState({ status: 'error', message: friendlyError(e) }))
  }, [client, userId])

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
  // Keyed by household: moving to another one (an approved join request) starts every hook fresh.
  return (
    <LiveApp
      key={state.membership.householdId}
      client={client}
      userId={userId}
      membership={state.membership}
      onSignOut={signOut}
      onMembershipChanged={refresh}
    />
  )
}

function LiveApp({
  client,
  userId,
  membership,
  onSignOut,
  onMembershipChanged,
}: {
  client: Client
  userId: string
  membership: Membership
  onSignOut: () => void
  onMembershipChanged: () => void
}) {
  const members = useMembers(client, membership)
  const data = useHouseholdData(client, membership, userId)
  if (!data.ready) return <LaunchScreen />
  return <MainTabs client={client} userId={userId} membership={membership} members={members} data={data} onSignOut={onSignOut} onMembershipChanged={onMembershipChanged} />
}
