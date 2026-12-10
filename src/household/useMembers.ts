import { useCallback, useEffect, useState } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { fetchMembers, listInviteCodes, type InviteCode, type Member, type Membership } from './api'

export interface MembersState {
  members: Member[] | null
  invites: InviteCode[]
  error: string | null
  reload: () => Promise<void>
}

/** Members and active invite codes of the current household (any member can invite). */
export function useMembers(client: Client, membership: Membership): MembersState {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<InviteCode[]>([])
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setError(null)
      const [m, codes] = await Promise.all([
        fetchMembers(client, membership.householdId),
        listInviteCodes(client, membership.householdId),
      ])
      setMembers(m)
      setInvites(codes)
    } catch (e) {
      setError(friendlyError(e))
    }
  }, [client, membership.householdId])

  useEffect(() => {
    void reload()
  }, [reload])

  return { members, invites, error, reload }
}
