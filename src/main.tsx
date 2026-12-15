import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { applyBoundedTextScale } from './lib/textScale'
import { applyReducedMotion } from './lib/motion'
import { unlockAudioOnFirstTap } from './lib/sound'
import { keepAppUpdated } from './lib/appUpdate'
import './index.css'

applyBoundedTextScale()
applyReducedMotion()
unlockAudioOnFirstTap()
// The service worker only exists in production builds (registerSW.js).
if (import.meta.env.PROD) keepAppUpdated()
// iOS Safari only applies :active press states once a touch listener exists on the page.
document.addEventListener('touchstart', () => undefined, { passive: true })

async function rootElement(): Promise<ReactNode> {
  const preview = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('preview') : null
  if (preview) {
    const { PreviewApp } = await import('./dev/Preview')
    return <PreviewApp screen={preview} />
  }
  return <App />
}

void rootElement().then((element) => {
  createRoot(document.getElementById('root')!).render(<StrictMode>{element}</StrictMode>)
})
