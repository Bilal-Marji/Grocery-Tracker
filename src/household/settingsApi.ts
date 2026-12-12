import type { Client } from '../lib/supabase'
import { passwordProblem } from '../auth/password'

// Household settings and account management (see supabase/migrations/20261210110000_membership_management.sql).
// RLS lets the owner and admins edit the household row and each member edit their own display name.

export interface HouseholdSettings {
  name: string
  peopleCount: number
  shoppingDow: number
}

export { MIN_PASSWORD as MIN_PASSWORD_LENGTH } from '../auth/password'

export async function updateHousehold(client: Client, householdId: string, s: HouseholdSettings): Promise<void> {
  const { error } = await client
    .from('household')
    .update({ name: s.name.trim(), people_count: s.peopleCount, shopping_dow: s.shoppingDow })
    .eq('id', householdId)
  if (error) throw error
}

export async function updateDisplayName(client: Client, householdId: string, userId: string, name: string): Promise<void> {
  const { error } = await client
    .from('household_member')
    .update({ display_name: name.trim() })
    .eq('household_id', householdId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function changePassword(client: Client, password: string): Promise<void> {
  const problem = passwordProblem(password)
  if (problem) throw new Error(problem)
  const { error } = await client.auth.updateUser({ password })
  if (error) throw error
}

export async function removeMember(client: Client, userId: string): Promise<void> {
  const { error } = await client.rpc('remove_member', { p_user_id: userId })
  if (error) throw error
}

/** Owner only: make someone an admin, or back to a regular member. */
export async function setMemberRole(client: Client, userId: string, role: 'admin' | 'member'): Promise<void> {
  const { error } = await client.rpc('set_member_role', { p_user_id: userId, p_role: role })
  if (error) throw error
}

export async function transferOwnership(client: Client, userId: string): Promise<void> {
  const { error } = await client.rpc('transfer_ownership', { p_user_id: userId })
  if (error) throw error
}

export async function leaveHousehold(client: Client): Promise<void> {
  const { error } = await client.rpc('leave_household')
  if (error) throw error
}

export async function deleteMyAccount(client: Client): Promise<void> {
  const { error } = await client.rpc('delete_my_account')
  if (error) throw error
}
