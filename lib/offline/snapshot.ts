import type { MapClient } from '@/lib/clients/types'
import type { TodayRoute } from '@/lib/pickups/types'

// Snimak poslednjih podataka dana sa servera (localStorage), za rad bez interneta:
// mapa i Danas mogu da se prikažu iz snimka kad server nije dostupan.
// Prodavnica stanja za useSyncExternalStore, kao lib/offline/outbox.ts.

export const SNAPSHOT_KEY = 'dk:today:v1'

export type RouteSnapshot = {
  day: string
  /** Kad je snimak upisan (vreme uređaja, ISO). */
  savedAt: string
  route: TodayRoute
  /** Klijenti bez odvoza danas (prekidač „Svi klijenti“ na mapi). */
  otherClients: MapClient[]
  hasClients: boolean
}

let cache: RouteSnapshot | null | undefined
const listeners = new Set<() => void>()

function isSnapshot(value: unknown): value is RouteSnapshot {
  if (typeof value !== 'object' || value === null) return false
  const snapshot = value as Partial<RouteSnapshot>
  return (
    typeof snapshot.day === 'string' &&
    typeof snapshot.savedAt === 'string' &&
    typeof snapshot.route === 'object' &&
    snapshot.route !== null &&
    typeof snapshot.route.loadedAt === 'string' &&
    Array.isArray(snapshot.route.pickups) &&
    Array.isArray(snapshot.otherClients)
  )
}

function read(): RouteSnapshot | null {
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isSnapshot(parsed) ? parsed : null
  } catch {
    return null
  }
}

function notify() {
  listeners.forEach((listener) => listener())
}

export function getRouteSnapshot(): RouteSnapshot | null {
  if (cache === undefined) cache = read()
  return cache
}

export function getServerRouteSnapshot(): RouteSnapshot | null {
  return null
}

export function subscribeToRouteSnapshot(onChange: () => void) {
  listeners.add(onChange)
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SNAPSHOT_KEY && event.key !== null) return
    cache = undefined
    onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/**
 * Upisuje podatke sa servera ako su noviji od snimka. Ekran Danas ne zna ostale
 * klijente, pa oni ostaju iz prethodnog snimka.
 */
export function saveRouteSnapshot(
  route: TodayRoute,
  map?: { otherClients: MapClient[]; hasClients: boolean },
) {
  const previous = getRouteSnapshot()
  const newer = !previous || route.loadedAt > previous.route.loadedAt
  const sameData = previous && previous.route.loadedAt === route.loadedAt
  // Isti podaci, ali sada i sa ostalim klijentima (mapa posle ekrana Danas).
  if (!newer && !(sameData && map)) return

  const next: RouteSnapshot = {
    day: route.day,
    savedAt: new Date().toISOString(),
    route,
    otherClients: map?.otherClients ?? previous?.otherClients ?? [],
    hasClients: map?.hasClients ?? previous?.hasClients ?? true,
  }
  cache = next
  try {
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next))
  } catch {
    // Pun prostor ili privatni režim: snimak važi do osvežavanja.
  }
  notify()
}

export function clearRouteSnapshot() {
  cache = null
  try {
    window.localStorage.removeItem(SNAPSHOT_KEY)
  } catch {
    // Nema localStorage-a: nema ni snimka.
  }
  notify()
}
