import type { NavApp } from '@/lib/route/navigation-links'

// Aplikacija za navigaciju, po uređaju (kao tema): localStorage, podrazumevano Google Maps.

export const NAV_APP_STORAGE_KEY = 'nav-app'
export const DEFAULT_NAV_APP: NavApp = 'google'

export function readNavApp(): NavApp {
  try {
    const value = window.localStorage.getItem(NAV_APP_STORAGE_KEY)
    return value === 'waze' || value === 'google' ? value : DEFAULT_NAV_APP
  } catch {
    return DEFAULT_NAV_APP
  }
}

export function getServerNavApp(): NavApp {
  return DEFAULT_NAV_APP
}

const listeners = new Set<() => void>()

/** Za useSyncExternalStore: promene u ovom i u drugim tabovima. */
export function subscribeToNavApp(onChange: () => void) {
  listeners.add(onChange)
  const onStorage = (event: StorageEvent) => {
    if (event.key === NAV_APP_STORAGE_KEY) onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function setNavApp(app: NavApp) {
  try {
    window.localStorage.setItem(NAV_APP_STORAGE_KEY, app)
  } catch {
    // localStorage nije dostupan (privatni režim); izbor važi do osvežavanja.
  }
  listeners.forEach((listener) => listener())
}
