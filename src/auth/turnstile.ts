import { useCallback, useEffect, useRef, useState } from 'react'

// Cloudflare Turnstile, the "are you human" check on sign-in, sign-up and the code emails.
// Supabase Auth checks the token on its side (Authentication > Attack Protection), so a script
// calling the API directly can't skip it. Tokens work once and for 5 minutes: get a fresh one
// after every try. The site key is public; the secret key lives only in the Supabase dashboard.
//
// Managed mode with appearance "interaction-only": the check runs by itself and only shows a
// checkbox when Cloudflare wants a tap.

/** The live widget, for app.grocerytrack.workers.dev. */
const SITE_KEY = '0x4AAAAAAGub8y203aTM8Mls'
/** Cloudflare's test key: always passes, on any address (local dev and previews). */
const TEST_SITE_KEY = '1x00000000000000000000AA'

export const TURNSTILE_SITE_KEY: string =
  import.meta.env.VITE_TURNSTILE_SITE_KEY ?? (import.meta.env.DEV ? TEST_SITE_KEY : SITE_KEY)

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface TurnstileOptions {
  sitekey: string
  appearance: 'always' | 'execute' | 'interaction-only'
  theme: 'auto' | 'light' | 'dark'
  size: 'normal' | 'flexible' | 'compact'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileOptions) => string
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('missing turnstile')))
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('load failed'))
    }
    document.head.appendChild(script)
  })
  return loading
}

/**
 * Holds the current token and hands it to whoever asks, waiting for the next one when there's
 * none yet (the check is still running, or someone has to tap the checkbox).
 */
export function createTokenBox() {
  let token: string | null = null
  let waiters: ((token: string) => void)[] = []
  return {
    set(next: string) {
      token = next
      const ready = waiters
      waiters = []
      for (const waiter of ready) waiter(next)
    },
    clear() {
      token = null
    },
    next(timeoutMs: number): Promise<string> {
      if (token) return Promise.resolve(token)
      return new Promise((resolve, reject) => {
        const waiter = (t: string) => {
          clearTimeout(timer)
          resolve(t)
        }
        const timer = setTimeout(() => {
          waiters = waiters.filter((w) => w !== waiter)
          reject(new Error("Still checking you're not a robot. Give it a second and try again."))
        }, timeoutMs)
        waiters.push(waiter)
      })
    },
  }
}

/** Renders the check into `containerRef` and gives out one token per try. */
export function useTurnstile() {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)
  const box = useRef(createTokenBox())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return
        widgetId.current = turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          appearance: 'interaction-only',
          theme: 'auto',
          size: 'flexible',
          callback: (token) => {
            setError(null)
            box.current.set(token)
          },
          'expired-callback': () => box.current.clear(),
          'error-callback': () => {
            box.current.clear()
            setError("We couldn't check you're not a robot. Reload the page and try again.")
          },
        })
      })
      .catch(() => {
        if (!cancelled) setError("The robot check didn't load. Check your connection and reload the page.")
      })
    return () => {
      cancelled = true
      if (widgetId.current) window.turnstile?.remove(widgetId.current)
      widgetId.current = null
    }
  }, [])

  const getToken = useCallback(() => box.current.next(30_000), [])

  /** A token works once: call after every try, whatever the result. */
  const reset = useCallback(() => {
    box.current.clear()
    if (widgetId.current) window.turnstile?.reset(widgetId.current)
  }, [])

  return { containerRef, getToken, reset, error }
}
