import { useCallback, useEffect, useState } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { fetchJoinRequests, fetchMembers, isAdminRole, listInviteCodes, type InviteCode, type JoinRequest, type Member, type Membership } from './api'

export interface MembersState {
  members: Member[] | null
  invites: InviteCode[]
  /** Waiting join requests (owner and admins only; empty for everyone else). */
  requests: JoinRequest[]
  error: string | null
  reload: () => Promise<void>
}

/** Members, active invite codes and waiting join requests of the current household. */
export function useMembers(client: Client, membership: Membership): MembersState {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<InviteCode[]>([])
  const [requests, setRequests] = useState<JoinRequest[]>([])
  const [error, setError] = useState<string | null>(null)
  const admin = isAdminRole(membership.role)

  const reload = useCallback(async () => {
    try {
      setError(null)
      const [m, codes, reqs] = await Promise.all([
        fetchMembers(client, membership.householdId),
        listInviteCodes(client, membership.householdId),
        admin ? fetchJoinRequests(client, membership.householdId) : Promise.resolve([]),
      ])
      setMembers(m)
      setInvites(codes)
      setRequests(reqs)
    } catch (e) {
      setError(friendlyError(e))
    }
  }, [client, membership.householdId, admin])

  useEffect(() => {
    void reload()
    // New requests and members show up when the app comes back, and every half minute while open.
    const onVisible = () => document.visibilityState === 'visible' && void reload()
    const id = setInterval(onVisible, 30_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload])

  return { members, invites, requests, error, reload }
}
