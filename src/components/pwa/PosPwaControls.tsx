import React from 'react'
import { Download, RefreshCw, Wifi, WifiOff } from 'lucide-react'
import { clearDeferredInstallPrompt, getDeferredInstallPrompt } from '../../pwa/register'

export type PosConnectionStatus = 'online' | 'offline' | 'reconnecting' | 'error'

export function PosPwaControls({ compact = false, status }: { compact?: boolean; status?: PosConnectionStatus }) {
  const [connectionStatus, setConnectionStatus] = React.useState<'online' | 'offline' | 'reconnecting' | 'error'>(() => navigator.onLine ? 'online' : 'offline')
  const [installPrompt, setInstallPrompt] = React.useState(() => getDeferredInstallPrompt())
  const [updateReady, setUpdateReady] = React.useState(false)
  const [installHelp, setInstallHelp] = React.useState(false)
  const [swError, setSwError] = React.useState(false)
  const visibleStatus = status ?? connectionStatus
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const manualInstallAvailable = /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && /Safari/.test(userAgent) && !/Chrome|CriOS/.test(userAgent))
  const alreadyInstalled = typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches

  React.useEffect(() => {
    const onOnline = () => setConnectionStatus('reconnecting')
    const onOffline = () => setConnectionStatus('offline')
    const onInstall = () => setInstallPrompt(getDeferredInstallPrompt())
    const onUpdate = () => setUpdateReady(true)
    const onError = () => setSwError(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('dmx-pwa-install-available', onInstall)
    window.addEventListener('dmx-pwa-update', onUpdate)
    window.addEventListener('dmx-pwa-registration-error', onError)
    void navigator.serviceWorker?.getRegistration('/').then((registration) => {
      if (registration?.waiting) setUpdateReady(true)
    })
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('dmx-pwa-install-available', onInstall)
      window.removeEventListener('dmx-pwa-update', onUpdate)
      window.removeEventListener('dmx-pwa-registration-error', onError)
    }
  }, [])

  const install = async () => {
    if (!installPrompt) { setInstallHelp((value) => !value); return }
    await installPrompt.prompt()
    await installPrompt.userChoice
    clearDeferredInstallPrompt()
    setInstallPrompt(null)
  }

  const update = async () => {
    if (!window.confirm('La nueva versión se instalará y recargará esta página. Guarda cualquier borrador antes de continuar.')) return
    const registration = await navigator.serviceWorker?.getRegistration('/')
    if (!registration?.waiting) return
    const onController = () => window.location.reload()
    navigator.serviceWorker.addEventListener('controllerchange', onController, { once: true })
    registration.waiting.postMessage('SKIP_WAITING')
  }

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-2' : 'flex flex-col gap-2'}>
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted" role="status" aria-live="polite">
        {visibleStatus === 'offline' ? <WifiOff className="h-3.5 w-3.5 text-warning" /> : <Wifi className={`h-3.5 w-3.5 ${visibleStatus === 'error' ? 'text-danger' : visibleStatus === 'reconnecting' ? 'text-warning' : 'text-success'}`} />}
        {visibleStatus === 'offline' ? 'Sin conexión' : visibleStatus === 'reconnecting' ? 'Reconectando…' : visibleStatus === 'error' ? 'Error de sincronización' : 'Conectado'}
      </span>
      {!alreadyInstalled && (installPrompt || manualInstallAvailable) && <button type="button" onClick={() => void install()} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-ink hover:border-brand">
        <Download className="h-3.5 w-3.5" /> Instalar POS
      </button>}
      {updateReady && <button type="button" onClick={() => void update()} className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-2.5 py-1.5 text-xs font-medium text-brand">
        <RefreshCw className="h-3.5 w-3.5" /> Actualizar aplicación
      </button>}
      {installHelp && !installPrompt && <p className="max-w-sm text-xs text-ink-muted">
        {/iPad|iPhone|iPod/.test(navigator.userAgent) ? 'En Safari, toca Compartir y elige “Agregar a pantalla de inicio”.' : /Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) ? 'En Safari para macOS, usa Archivo → Agregar al Dock.' : 'Abre el menú del navegador y elige “Instalar aplicación” o “Instalar DigitalizandoMX POS”.'}
      </p>}
      {swError && <span className="text-xs text-warning">La instalación sin conexión no está disponible en esta sesión.</span>}
    </div>
  )
}

export function PosOfflineScreen() {
  React.useEffect(() => {
    const reloadWhenOnline = () => window.location.reload()
    window.addEventListener('online', reloadWhenOnline, { once: true })
    return () => window.removeEventListener('online', reloadWhenOnline)
  }, [])
  return <main className="min-h-screen bg-canvas p-6 text-ink">
    <section className="mx-auto mt-12 max-w-lg space-y-5 rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <div><p className="text-sm font-semibold text-brand">DigitalizandoMX POS</p><h1 className="mt-2 text-2xl font-bold">Estás sin conexión</h1></div>
      <p className="text-sm text-ink-muted">La interfaz está disponible, pero el catálogo, el inventario y los datos de tu negocio no se cargan sin conexión. Las ventas, cobros, cancelaciones y ajustes quedan deshabilitados hasta reconectar.</p>
      <PosPwaControls />
      <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Reintentar conexión</button>
    </section>
  </main>
}
