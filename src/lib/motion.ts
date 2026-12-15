// Reduce Motion: on when the phone's own setting is on, or when this phone's in-app switch is on
// (Household > Reduce Motion). When on, `<html data-reduce-motion>` is set: CSS uses it through the
// `reduce-motion:` variant, and components read it with useReducedMotion(). Things fade in place
// instead of sliding or bouncing; anything that follows a finger still follows it.

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'groceries.reduceMotion'
const CHANGE = 'groceries:reduce-motion'
const QUERY = '(prefers-reduced-motion: reduce)'

/** The rule itself: either source turns it on. */
export function resolveReducedMotion(system: boolean, stored: string | null): boolean {
  return system || stored === 'on'
}

export function appReducesMotion(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

export function systemReducesMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches
}

export function reducesMotion(): boolean {
  let stored: string | null = null
  try {
    stored = globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
  } catch {
    // Blocked storage: only the phone's setting counts.
  }
  return resolveReducedMotion(systemReducesMotion(), stored)
}

export function setAppReducesMotion(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // Private mode or blocked storage: the setting just won't persist.
  }
  window.dispatchEvent(new Event(CHANGE))
}

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia?.(QUERY)
  media?.addEventListener('change', onChange)
  window.addEventListener(CHANGE, onChange)
  // Another tab of the app changed the switch.
  window.addEventListener('storage', onChange)
  return () => {
    media?.removeEventListener('change', onChange)
    window.removeEventListener(CHANGE, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** Keeps `<html data-reduce-motion>` in step with both settings. Call once at startup. */
export function applyReducedMotion(): void {
  const apply = () => document.documentElement.toggleAttribute('data-reduce-motion', reducesMotion())
  apply()
  subscribe(apply)
}

/** True while Reduce Motion is on (phone setting or in-app switch). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducesMotion, () => false)
}

/** True while the phone's own Reduce Motion setting is on. */
export function useSystemReducesMotion(): boolean {
  return useSyncExternalStore(subscribe, systemReducesMotion, () => false)
}
