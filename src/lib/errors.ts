/** Turns Supabase / Postgres errors into short messages a household member can act on. */
export function friendlyError(error: unknown): string {
  const message =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : String(error)

  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.'
  if (/failed to fetch|network/i.test(message)) return 'No connection. Check your internet and try again.'
  if (/already belong/i.test(message)) return 'You are already part of a household.'
  if (/no invitation/i.test(message)) return 'This invitation is no longer valid.'
  if (/household_invite_pkey|duplicate key/i.test(message)) return 'That already exists.'
  if (/row-level security|permission denied/i.test(message)) return 'You do not have permission to do that.'
  return message
}
