// Invite links look like `${origin}/join/<CODE>`. When opened signed out, the code is parked in
// localStorage so it survives sign-in and HouseholdSetup can prefill it.

const KEY = 'pendingInviteCode'
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function isValidCode(code: string): boolean {
  return CODE_RE.test(code)
}

export function inviteLink(code: string): string {
  return `${location.origin}/join/${code}`
}

/** The code in the current URL path (/join/<CODE>), if any. */
export function codeFromPath(): string | null {
  const m = /^\/join\/([^/?#]+)/i.exec(location.pathname)
  if (!m?.[1]) return null
  const code = normalizeCode(decodeURIComponent(m[1]))
  return isValidCode(code) ? code : null
}

/** Saves a /join/<CODE> path's code for after sign-in. Call while signed out. */
export function rememberInviteFromPath(): void {
  const code = codeFromPath()
  if (!code) return
  try {
    localStorage.setItem(KEY, code)
  } catch {
    // Storage blocked: the code is still in the URL if the page is not reloaded.
  }
}

export function pendingInviteCode(): string | null {
  const fromPath = codeFromPath()
  if (fromPath) return fromPath
  try {
    const saved = localStorage.getItem(KEY)
    return saved && isValidCode(saved) ? saved : null
  } catch {
    return null
  }
}

/** Forgets the saved code and drops /join/<CODE> from the address bar. */
export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  if (codeFromPath()) history.replaceState(null, '', '/')
}
