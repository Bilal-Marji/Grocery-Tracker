import { useCallback, useEffect, useState } from 'react'
import { supabase, type Client } from './lib/supabase'
import { friendlyError } from './lib/errors'
import { useSession } from './auth/useSession'
import { LoginScreen } from './auth/LoginScreen'
import { fetchMembership, type Membership } from './household/api'
import { HouseholdSetup } from './household/HouseholdSetup'
import { HomeScreen } from './household/HomeScreen'
import { Button, CenteredMessage } from './ui/controls'

export default function App() {
  if (!supabase) {
    return (
      <CenteredMessage>
        This build is missing its Supabase settings. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then
        rebuild.
      </CenteredMessage>
    )
  }
  return <AuthGate client={supabase} />
}

function AuthGate({ client }: { client: Client }) {
  const session = useSession(client)
  if (session === undefined) return <CenteredMessage>Loading…</CenteredMessage>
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

  if (state.status === 'loading') return <CenteredMessage>Loading…</CenteredMessage>
  if (state.status === 'error') {
    return (
      <CenteredMessage>
        <div className="flex flex-col items-center gap-4">
          <p>{state.message}</p>
          <Button variant="secondary" onClick={load}>
            Try again
          </Button>
        </div>
      </CenteredMessage>
    )
  }
  if (!state.membership) return <HouseholdSetup client={client} onDone={load} onSignOut={signOut} />
  return <HomeScreen client={client} userId={userId} membership={state.membership} onSignOut={signOut} />
}
