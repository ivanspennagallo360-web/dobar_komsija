import { KG_CENTER, isWithinKragujevac } from '@/lib/geocoding/bounds'
import type { StartSource } from '@/lib/pickups/types'
import { readLastPosition, saveLastPosition } from './last-position'

// GPS pozicija radnika kao prodavnica stanja (useSyncExternalStore).
//
// watchPosition počinje kad se prijavi prvi slušalac, a clearWatch se zove kad se
// odjavi poslednji. Pod <Activity> skrivena stranica gasi efekte i odjavljuje se,
// pa u svakom trenutku postoji najviše jedan GPS watch.
//
// Pozicija daleko van Kragujevca se ignoriše (npr. gotove lokacije u DevTools-u).

export type GeoStatus = 'idle' | 'ok' | 'denied' | 'unavailable' | 'unsupported' | 'outside'

export type GeoPosition = {
  latitude: number
  longitude: number
  /** Preciznost u metrima. */
  accuracy: number
  timestamp: number
}

export type GeoSnapshot = {
  status: GeoStatus
  /** Samo kad je status 'ok'. */
  position: GeoPosition | null
}

const IDLE: GeoSnapshot = { status: 'idle', position: null }

let snapshot: GeoSnapshot = IDLE
let watchId: number | null = null
const listeners = new Set<() => void>()

function emit(next: GeoSnapshot) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

function onPosition(raw: GeolocationPosition) {
  const { latitude, longitude, accuracy } = raw.coords
  if (!isWithinKragujevac(latitude, longitude)) {
    if (snapshot.status !== 'outside') emit({ status: 'outside', position: null })
    return
  }
  const previous = snapshot.position
  if (
    snapshot.status === 'ok' &&
    previous &&
    previous.latitude === latitude &&
    previous.longitude === longitude &&
    previous.accuracy === accuracy
  ) {
    return
  }
  const position = { latitude, longitude, accuracy, timestamp: raw.timestamp }
  saveLastPosition(position)
  emit({ status: 'ok', position })
}

function onError(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) {
    emit({ status: 'denied', position: null })
    return
  }
  // Signal se privremeno izgubio: poslednja dobra pozicija ostaje dok ne stigne nova.
  if (snapshot.status === 'ok') return
  if (snapshot.status !== 'unavailable') emit({ status: 'unavailable', position: null })
}

function isSupported() {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator && window.isSecureContext
}

function startWatch() {
  if (watchId !== null) return
  if (!isSupported()) {
    if (snapshot.status !== 'unsupported') emit({ status: 'unsupported', position: null })
    return
  }
  watchId = navigator.geolocation.watchPosition(onPosition, onError, {
    enableHighAccuracy: true,
    maximumAge: 10_000,
    timeout: 20_000,
  })
}

function stopWatch() {
  if (watchId === null) return
  navigator.geolocation.clearWatch(watchId)
  watchId = null
}

/**
 * Ponovo pokreće GPS posle odbijene dozvole (dugme „Moja lokacija“). Watch koji je
 * dobio PERMISSION_DENIED se ne oporavlja sam, ni kad radnik posle dozvoli lokaciju u
 * podešavanjima pregledača. Ako je dozvola i dalje odbijena, status se odmah vraća na
 * 'denied'.
 */
export function retryGeolocation() {
  if (snapshot.status !== 'denied' || listeners.size === 0) return
  stopWatch()
  emit(IDLE)
  startWatch()
}

export function subscribeToGeolocation(onChange: () => void) {
  listeners.add(onChange)
  if (listeners.size === 1) startWatch()
  return () => {
    listeners.delete(onChange)
    if (listeners.size === 0) stopWatch()
  }
}

export function getGeolocationSnapshot(): GeoSnapshot {
  return snapshot
}

export function getServerGeolocationSnapshot(): GeoSnapshot {
  return IDLE
}

/**
 * Prva GPS pozicija, najviše timeoutMs. Ako GPS nije dostupan ili je odbijen,
 * odmah vraća null. Za vreme čekanja drži GPS uključen (privremeni slušalac).
 */
export function waitForPosition(timeoutMs: number): Promise<GeoPosition | null> {
  return new Promise((resolve) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const finish = (position: GeoPosition | null) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      // Odjava posle trenutnog slanja obaveštenja (ne usred iteracije kroz slušaoce).
      queueMicrotask(() => unsubscribe())
      resolve(position)
    }

    const check = () => {
      const { status, position } = snapshot
      if (status === 'ok' && position) finish(position)
      else if (status === 'denied' || status === 'unsupported' || status === 'outside') finish(null)
    }

    // finish() odjavljuje tek u mikrozadatku, pa je unsubscribe tada već dodeljen.
    const unsubscribe = subscribeToGeolocation(check)
    check()
    if (!settled) timer = setTimeout(() => finish(null), timeoutMs)
  })
}

export type StartPoint = { latitude: number; longitude: number; source: StartSource }

/**
 * Početna tačka za optimizaciju: GPS (čeka najviše timeoutMs), pa poslednja poznata
 * pozicija sa uređaja, pa centar Kragujevca.
 */
export async function resolveStartPoint(timeoutMs = 8000): Promise<StartPoint> {
  const position = await waitForPosition(timeoutMs)
  if (position) return { latitude: position.latitude, longitude: position.longitude, source: 'gps' }
  const last = readLastPosition()
  if (last) return { latitude: last.latitude, longitude: last.longitude, source: 'last_known' }
  return { latitude: KG_CENTER[0], longitude: KG_CENTER[1], source: 'default' }
}
