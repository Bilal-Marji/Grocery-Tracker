/** Turns Supabase / Postgres errors into short, friendly messages a household member can act on. */
export function friendlyError(error: unknown): string {
  const message =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : String(error)

  if (/invalid login credentials/i.test(message)) return "Hmm, that email and password don't match. Try again?"
  if (/failed to fetch|network|load failed/i.test(message)) return "Can't reach the internet right now. Check your connection and try again."
  if (/already belong/i.test(message)) return "You're already part of a household."
  if (/invalid or has expired|no invitation/i.test(message)) return 'That invite code has expired or was revoked. Ask for a new one.'
  if (/household_invite_pkey|duplicate key/i.test(message)) return "They're already invited."
  if (/row-level security|permission denied/i.test(message)) return "Only the household owner can do that."
  return message
}
