import { describe, expect, it } from 'vitest'
import { canAddToHomeScreen, pageFor } from './pages'

describe('pageFor', () => {
  it('opens Privacy and Terms by address, with or without a trailing slash', () => {
    expect(pageFor('/privacy')).toBe('privacy')
    expect(pageFor('/privacy/')).toBe('privacy')
    expect(pageFor('/Terms')).toBe('terms')
  })

  it('treats everything else as the app', () => {
    for (const path of ['/', '', '/join/K7QH2MXP', '/privacy-policy', '/terms/extra']) expect(pageFor(path)).toBe('app')
  })
})

describe('canAddToHomeScreen', () => {
  const iphoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  const ipadSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
  const iphoneChrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'
  const desktopChrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

  it('shows the steps in iPhone and iPad Safari', () => {
    expect(canAddToHomeScreen({ userAgent: iphoneSafari, maxTouchPoints: 5 }, false)).toBe(true)
    expect(canAddToHomeScreen({ userAgent: ipadSafari, maxTouchPoints: 5 }, false)).toBe(true)
  })

  it('hides them once the app is on the Home Screen, and elsewhere', () => {
    expect(canAddToHomeScreen({ userAgent: iphoneSafari, maxTouchPoints: 5, standalone: true }, false)).toBe(false)
    expect(canAddToHomeScreen({ userAgent: iphoneSafari, maxTouchPoints: 5 }, true)).toBe(false)
    expect(canAddToHomeScreen({ userAgent: iphoneChrome, maxTouchPoints: 5 }, false)).toBe(false)
    expect(canAddToHomeScreen({ userAgent: ipadSafari, maxTouchPoints: 0 }, false)).toBe(false) // a real Mac
    expect(canAddToHomeScreen({ userAgent: desktopChrome, maxTouchPoints: 0 }, false)).toBe(false)
  })
})
