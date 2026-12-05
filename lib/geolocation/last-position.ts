import { isWithinKragujevac } from '@/lib/geocoding/bounds'
import { haversineMeters } from '@/lib/route/geo'

// Poslednja poznata GPS pozicija na ovom uređaju (localStorage).
// Upisuje se najviše na 30 s ili kad se radnik pomeri više od 100 m.

export type StoredPosition = {
  latitude: number
  longitude: number
  accuracy: number
  timestamp: number
}

const STORAGE_KEY = 'last-position'
const MIN_INTERVAL_MS = 30_000
const MIN_DISTANCE_M = 100

let lastSaved: StoredPosition | null = null

export function readLastPosition(): StoredPosition | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<StoredPosition>
    if (
      typeof value.latitude !== 'number' ||
      typeof value.longitude !== 'number' ||
      !isWithinKragujevac(value.latitude, value.longitude)
    ) {
      return null
    }
    return {
      latitude: value.latitude,
      longitude: value.longitude,
      accuracy: typeof value.accuracy === 'number' ? value.accuracy : 0,
      timestamp: typeof value.timestamp === 'number' ? value.timestamp : 0,
    }
  } catch {
    return null
  }
}

export function saveLastPosition(position: StoredPosition) {
  const previous = lastSaved ?? readLastPosition()
  if (
    previous &&
    position.timestamp - previous.timestamp < MIN_INTERVAL_MS &&
    haversineMeters([previous.latitude, previous.longitude], [position.latitude, position.longitude]) <
      MIN_DISTANCE_M
  ) {
    return
  }
  lastSaved = position
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(position))
  } catch {
    // localStorage nije dostupan; pozicija važi samo dok je stranica otvorena.
  }
}
