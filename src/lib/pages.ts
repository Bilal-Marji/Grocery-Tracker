// The few addresses that open a page of their own, signed in or not. Everything else is the app
// (its tabs live in the hash, and invite links in /join/<code>).

export type Page = 'privacy' | 'terms' | 'app'

export function pageFor(pathname: string): Page {
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  return 'app'
}

/**
 * Whether to show "Add to Home Screen" steps: iPhone or iPad Safari, not already opened from the
 * Home Screen. Other iOS browsers hide the option deeper, so they get no steps rather than wrong ones.
 */
export function canAddToHomeScreen(
  nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & { standalone?: boolean },
  displayModeStandalone: boolean,
): boolean {
  const ua = nav.userAgent
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)
  const safari = /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)
  return ios && safari && nav.standalone !== true && !displayModeStandalone
}
