import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Client } from '../lib/supabase'

/** undefined while the stored session is being restored, null when signed out. */
export function useSession(client: Client): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    client.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session)
    })
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      if (active) setSession(next)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  return session
}
