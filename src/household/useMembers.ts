import { useCallback, useEffect, useState } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { fetchInvites, fetchMembers, type Member, type Membership } from './api'

export interface MembersState {
  members: Member[] | null
  invites: string[]
  error: string | null
  reload: () => Promise<void>
}

/** Members (and, for the owner, pending invites) of the current household. */
export function useMembers(client: Client, membership: Membership): MembersState {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const isOwner = membership.role === 'owner'

  const reload = useCallback(async () => {
    try {
      setError(null)
      setMembers(await fetchMembers(client, membership.householdId))
      if (isOwner) setInvites(await fetchInvites(client, membership.householdId))
    } catch (e) {
      setError(friendlyError(e))
    }
  }, [client, membership.householdId, isOwner])

  useEffect(() => {
    void reload()
  }, [reload])

  return { members, invites, error, reload }
}
