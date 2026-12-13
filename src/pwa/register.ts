export type DeferredInstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> }
let deferredInstallPrompt: DeferredInstallPrompt | null = null

export function getDeferredInstallPrompt() { return deferredInstallPrompt }
export function clearDeferredInstallPrompt() { deferredInstallPrompt = null }

export function registerPwaServiceWorker() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredInstallPrompt = event as DeferredInstallPrompt
    window.dispatchEvent(new Event('dmx-pwa-install-available'))
  })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return

  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((registration) => {
      if (registration.waiting) window.dispatchEvent(new Event('dmx-pwa-update'))
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            window.dispatchEvent(new Event('dmx-pwa-update'))
          }
        })
      })
      window.setInterval(() => { void registration.update() }, 60 * 60 * 1000)
    }).catch(() => {
      window.dispatchEvent(new Event('dmx-pwa-registration-error'))
    })
  }, { once: true })
}
