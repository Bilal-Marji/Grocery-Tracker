/** Turns Supabase / Postgres errors into short, friendly messages a household member can act on. */
export function friendlyError(error: unknown): string {
  const message =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : String(error)

  if (/invalid login credentials/i.test(message)) return "Hmm, that email and password don't match. Try again?"
  // Supabase refused the Turnstile token: missing, already used, or expired (auth/turnstile.ts).
  if (/captcha/i.test(message)) return "We couldn't check you're not a robot. Wait a moment and try again."
  if (/failed to fetch|network|load failed/i.test(message)) return "Can't reach the internet right now. Check your connection and try again."
  if (/already belong/i.test(message)) return "You're already part of a household."
  if (/invalid or has expired|no invitation/i.test(message)) return 'That invite code has expired or was revoked. Ask for a new one.'
  if (/item_household_name_uq/i.test(message)) return 'You already have an item with that name.'
  if (/store_household_name_uq/i.test(message)) return 'That store is already on your list.'
  if (/user already registered/i.test(message)) return 'That email already has an account. Try signing in, or reset the password.'
  if (/signups not allowed|signup is disabled/i.test(message)) return "New accounts aren't open yet. Try again soon."
  if (/password should contain|weak password/i.test(message)) return 'Use a password with both letters and numbers, at least 8 characters.'
  if (/token has expired|otp.*(expired|invalid)|invalid.*otp/i.test(message)) return 'That code is wrong or has expired. Send another one.'
  if (/they now own a household/i.test(message)) return 'They now own a household with other people in it, so they need to hand it over before they can join.'
  if (/hand over ownership/i.test(message)) return 'You own a household with other people in it. Make someone else the owner first.'
  if (/already in this household/i.test(message)) return "You're already in this household."
  if (/join request not found/i.test(message)) return 'That request is gone. Someone may have answered it already.'
  if (/admins can only remove regular members/i.test(message)) return 'Admins can remove regular members only. Ask the owner.'
  if (/only the owner/i.test(message)) return 'Only the owner can do that.'
  if (/rate limit (exceeded|reached)/i.test(message)) return "Whoa, that's a lot at once. Give it a minute and try again."
  const cap = /household limit reached: (.+)/i.exec(message)
  if (cap) return `Your household has reached its limit (${cap[1]}).`
  if (/at most 150 purchases/i.test(message)) return 'That trip has more than 150 items. Finish it in two goes.'
  if (/unknown time zone/i.test(message)) return "That time zone isn't one we recognise."
  // Item saves (add_items / save_item) and the limits on item fields.
  if (/item not found/i.test(message)) return "You can't change that item any more. Try refreshing."
  // Raised for the caller (adding items) and for the person acted on (removing, roles, ownership).
  if (/not a member of this household/i.test(message)) return "Someone here isn't in the household any more. Refresh and try again."
  if (/between 1 and 10 sizes/i.test(message)) return 'An item can have up to 10 sizes.'
  if (/exactly one size must be the default|needs a usual size/i.test(message)) return 'Pick one size as the usual one.'
  if (/between 1 and 50 items/i.test(message)) return 'Add up to 50 items at a time.'
  if (/package_size_label_check/i.test(message)) return 'Keep package names to 40 characters or fewer.'
  if (/item_name_check/i.test(message)) return 'Give it a name of up to 60 characters.'
  if (/item_brand_check/i.test(message)) return 'Keep the brand to 60 characters or fewer.'
  if (/duplicate key/i.test(message)) return 'That already exists.'
  if (/row-level security|permission denied/i.test(message)) return "You don't have permission to do that."
  // Some failures (like an empty 502 from a proxy) carry no text: never hand back an empty message.
  return message.trim() || "Something went wrong on our side. Try again in a moment."
}
