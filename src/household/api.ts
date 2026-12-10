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

export interface InvitePreview {
  householdName: string
  invitedByName: string | null
}

export interface InviteCode {
  code: string
  expiresAt: string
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

/** Makes a new shareable code for the household (any member can invite). */
export async function createInviteCode(client: Client, householdId: string): Promise<string> {
  const { data, error } = await client.rpc('create_invite_code', { p_household_id: householdId })
  if (error) throw error
  return data as string
}

/** Who invited you and to which household; null when the code is unknown, expired or revoked. Signed-in only, and rate limited. */
export async function previewInvite(client: Client, code: string): Promise<InvitePreview | null> {
  const { data, error } = await client.rpc('invite_preview', { p_code: code })
  if (error) throw error
  const row = (data as { household_name: string; invited_by_name: string | null }[] | null)?.[0]
  return row ? { householdName: row.household_name, invitedByName: row.invited_by_name } : null
}

export async function joinWithCode(client: Client, code: string, displayName: string): Promise<string> {
  const { data, error } = await client.rpc('join_with_code', { p_code: code, p_display_name: displayName })
  if (error) throw error
  // A wrong code answers null (so every guess counts against the limit).
  if (!data) throw new Error('This invite code is invalid or has expired.')
  return data as string
}

/** Active (unexpired, unrevoked) codes of the household, newest first. */
export async function listInviteCodes(client: Client, householdId: string): Promise<InviteCode[]> {
  const { data, error } = await client
    .from('household_invite_code')
    .select('code, expires_at')
    .eq('household_id', householdId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data as { code: string; expires_at: string }[]).map((r) => ({ code: r.code, expiresAt: r.expires_at }))
}

export async function revokeInviteCode(client: Client, code: string) {
  const { error } = await client
    .from('household_invite_code')
    .update({ revoked_at: new Date().toISOString() })
    .eq('code', code)
  if (error) throw error
}
