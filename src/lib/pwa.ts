import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let installEvent: InstallEvent | null = null
let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()
let snapshot = { canInstall: false, hasUpdate: false }
function emit() {
  snapshot = { canInstall: !!installEvent, hasUpdate: !!waiting }
  for (const fn of listeners) fn()
}

export function registerServiceWorker() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallEvent; emit() })
  window.addEventListener('appinstalled', () => { installEvent = null; emit() })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // só recarrega quando a troca foi pedida em "Atualizar", não na primeira instalação
    if (reloading) location.reload()
  })
  update = () => { reloading = true; waiting?.postMessage('atualizar') }
  void navigator.serviceWorker.register('/sw.js').then((reg) => {
    const ready = () => { if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; emit() } }
    ready()
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', ready))
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}) })
  }).catch(() => { /* sem service worker o app funciona, só não abre sem internet */ })
}
let update = () => {}
export const applyUpdate = () => update()
export async function install() {
  const e = installEvent
  if (!e) return
  await e.prompt()
  installEvent = null
  emit()
}
export const usePwa = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, () => snapshot)
/** Aberto pelo ícone, e não numa aba. O iPhone também avisa por `navigator.standalone`. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export type Device = 'iphone' | 'android' | 'computador'
/** O iPad se apresenta como Mac; a tela de toque denuncia. */
export function device(ua = navigator.userAgent, touch = navigator.maxTouchPoints): Device {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'iphone'
  return /Android/.test(ua) ? 'android' : 'computador'
}
/** Pede para o navegador não apagar a cópia do aparelho quando faltar espaço. */
export const keepData = () => void navigator.storage?.persist?.().catch(() => false)
const LATER = 'life:instalar-depois'
/** No celular, dentro do navegador, vale oferecer a instalação uma vez. */
export function suggestInstall(): boolean {
  if (!import.meta.env.PROD || isInstalled() || device() === 'computador') return false
  try { return !localStorage.getItem(LATER) } catch { return false }
}
export function installLater() { try { localStorage.setItem(LATER, '1') } catch { /* navegação privada */ } }
