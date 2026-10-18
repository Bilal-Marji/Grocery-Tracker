import type { Client } from '../lib/supabase'

// Thin, typed wrappers over the household tables and RPCs (see supabase/migrations).
// Row Level Security on the server decides what each call can see or change.

export type Role = 'owner' | 'member'

export interface Membership {
  householdId: string
  householdName: string
  timezone: string
  shoppingDow: number
  peopleCount: number
  role: Role
  displayName: string
}

export interface Member {
  userId: string
  displayName: string
  role: Role
}

export interface PendingInvite {
  householdId: string
  householdName: string
  invitedByName: string | null
}

interface MembershipRow {
  household_id: string
  role: Role
  display_name: string
  household: { name: string; timezone: string; shopping_dow: number; people_count: number } | null
}

export async function fetchMembership(client: Client, userId: string): Promise<Membership | null> {
  const { data, error } = await client
    .from('household_member')
    .select('household_id, role, display_name, household:household_id (name, timezone, shopping_dow, people_count)')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle<MembershipRow>()
  if (error) throw error
  if (!data?.household) return null
  return {
    householdId: data.household_id,
    householdName: data.household.name,
    timezone: data.household.timezone,
    shoppingDow: data.household.shopping_dow,
    peopleCount: data.household.people_count,
    role: data.role,
    displayName: data.display_name,
  }
}

export async function fetchPendingInvites(client: Client): Promise<PendingInvite[]> {
  const { data, error } = await client.rpc('my_pending_invites')
  if (error) throw error
  return (data as { household_id: string; household_name: string; invited_by_name: string | null }[]).map((r) => ({
    householdId: r.household_id,
    householdName: r.household_name,
    invitedByName: r.invited_by_name,
  }))
}

export interface NewHousehold {
  name: string
  displayName: string
  timezone: string
  peopleCount: number
  shoppingDow: number
}

export async function createHousehold(client: Client, input: NewHousehold): Promise<string> {
  const { data, error } = await client.rpc('create_household', {
    p_name: input.name,
    p_display_name: input.displayName,
    p_timezone: input.timezone,
    p_people_count: input.peopleCount,
    p_shopping_dow: input.shoppingDow,
  })
  if (error) throw error
  return data as string
}

export async function acceptInvite(client: Client, householdId: string, displayName: string): Promise<void> {
  const { error } = await client.rpc('accept_household_invite', {
    p_household_id: householdId,
    p_display_name: displayName,
  })
  if (error) throw error
}

export async function fetchMembers(client: Client, householdId: string): Promise<Member[]> {
  const { data, error } = await client
    .from('household_member')
    .select('user_id, display_name, role')
    .eq('household_id', householdId)
    .order('joined_at')
  if (error) throw error
  return (data as { user_id: string; display_name: string; role: Role }[]).map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
  }))
}

export async function fetchInvites(client: Client, householdId: string): Promise<string[]> {
  const { data, error } = await client
    .from('household_invite')
    .select('email')
    .eq('household_id', householdId)
    .order('created_at')
  if (error) throw error
  return (data as { email: string }[]).map((r) => r.email)
}

export async function inviteMember(client: Client, householdId: string, email: string, invitedBy: string) {
  const { error } = await client
    .from('household_invite')
    .insert({ household_id: householdId, email: email.trim().toLowerCase(), invited_by: invitedBy })
  if (error) throw error
}

export async function cancelInvite(client: Client, householdId: string, email: string) {
  const { error } = await client.from('household_invite').delete().eq('household_id', householdId).eq('email', email)
  if (error) throw error
}
