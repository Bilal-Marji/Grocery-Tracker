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
  if (/item_household_name_uq/i.test(message)) return 'You already have an item with that name.'
  if (/store_household_name_uq/i.test(message)) return 'That store is already on your list.'
  if (/user already registered/i.test(message)) return 'That email already has an account. Try signing in, or reset the password.'
  if (/signups not allowed|signup is disabled/i.test(message)) return "New accounts aren't open yet. Try again soon."
  if (/password should contain|weak password/i.test(message)) return 'Use a password with both letters and numbers, at least 10 characters.'
  if (/token has expired|otp.*(expired|invalid)|invalid.*otp/i.test(message)) return 'That code is wrong or has expired. Send another one.'
  if (/duplicate key/i.test(message)) return 'That already exists.'
  if (/row-level security|permission denied/i.test(message)) return "You don't have permission to do that."
  return message
}
