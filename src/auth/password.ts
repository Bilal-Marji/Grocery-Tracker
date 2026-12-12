// The password rule, matching supabase/config.toml ([auth] minimum_password_length and
// password_requirements = "letters_digits"). Supabase Auth enforces it on the server; checking here
// first just gives a clearer message, and catches a weak new password before a reset code is spent.

export const MIN_PASSWORD = 8

/** Why this password would be refused, or null when it's fine. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`
  if (!/[a-z]/i.test(password) || !/[0-9]/.test(password)) return 'Use both letters and numbers.'
  return null
}
