// Keeps the installed app on the latest deploy.
//
// The service worker caches the app for offline use. A new deploy installs a new service worker,
// which takes over straight away (skipWaiting + clientsClaim in vite.config.ts) instead of waiting
// for every copy of the app to close: an iPhone home-screen app is usually resumed, not closed, so
// it could otherwise run an old version for weeks. Once the new version is in control, the page
// reloads onto it. Offline logs wait in localStorage (data/outbox.ts), so a reload never loses them.

interface UpdateDeps {
  sw: ServiceWorkerContainer | undefined
  doc: Pick<Document, 'visibilityState' | 'addEventListener'>
  reload: () => void
}

function browserDeps(): UpdateDeps {
  return {
    sw: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
    doc: document,
    reload: () => window.location.reload(),
  }
}

export function keepAppUpdated({ sw, doc, reload }: UpdateDeps = browserDeps()): void {
  if (!sw) return

  // The very first install also takes control of the page: nothing old to replace, so no reload.
  let hadController = sw.controller !== null
  let reloading = false
  sw.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    if (reloading) return
    reloading = true
    reload()
  })

  // Browsers look for a new version when the app is opened. Also look whenever it comes back to
  // the foreground, since a resumed app never "opens" again.
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState !== 'visible') return
    sw.getRegistration()
      .then((registration) => registration?.update())
      .catch(() => undefined) // offline or no service worker yet: try again next time
  })
}
