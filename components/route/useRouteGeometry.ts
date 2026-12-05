'use client'

import { useEffect, useRef, useState } from 'react'

import { haversineMeters } from '@/lib/route/geo'

/** Zašto je linija približna: servis za rute, internet, istekla prijava ili neispravna tačka. */
export type LineProblem = 'service' | 'offline' | 'session' | 'invalid'

export type RouteLine = {
  /** [lat, lng] */
  coordinates: [number, number][]
  /** Isprekidane prave linije: prava linija puta nije dobijena. */
  approximate: boolean
  /** Samo kad je approximate. */
  problem: LineProblem | null
}

export type LinePoint = { id: string; latitude: number; longitude: number }
export type WorkerPoint = { latitude: number; longitude: number }

/** Linija se računa iznova kad je radnik dalje od ovoga od početka linije… */
const MOVE_THRESHOLD_M = 300
/** …i prošlo je bar ovoliko od prethodnog računanja. */
const MIN_REFRESH_MS = 60_000
const DEBOUNCE_MS = 350
const MAX_POINTS = 100

async function fetchLine(points: [number, number][], signal: AbortSignal): Promise<RouteLine | null> {
  const approximate = (problem: LineProblem): RouteLine => ({ coordinates: points, approximate: true, problem })
  let response: Response
  try {
    response = await fetch('/api/ruta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points }),
      signal,
    })
  } catch {
    return signal.aborted ? null : approximate('offline')
  }

  if (response.status === 401) return approximate('session')
  if (response.status === 400) return approximate('invalid')
  try {
    const data = (await response.json()) as { ok?: boolean; coordinates?: [number, number][] }
    if (response.ok && data.ok && Array.isArray(data.coordinates) && data.coordinates.length >= 2) {
      return { coordinates: data.coordinates, approximate: false, problem: null }
    }
  } catch {
    if (signal.aborted) return null
  }
  return approximate('service')
}

/**
 * Linija rute kroz preostale stanice (od radnika, ako je GPS dostupan).
 * Računa se iznova samo kad se promeni redosled preostalih stanica, ili kad je radnik
 * više od 300 m od početka linije i prošlo je bar 60 s. Nikad na svaki GPS signal.
 * Zahtev ide sa malim odlaganjem, a zastareli zahtev se prekida.
 */
export function useRouteGeometry(stops: readonly LinePoint[], worker: WorkerPoint | null): RouteLine | null {
  const [line, setLine] = useState<RouteLine | null>(null)
  const stopsKey = stops.map((stop) => `${stop.id}@${stop.latitude.toFixed(5)},${stop.longitude.toFixed(5)}`).join('|')

  // Poslednji pokrenut zahtev: za koji redosled, od koje tačke i kada.
  const lastRef = useRef<{ stopsKey: string | null; start: WorkerPoint | null; at: number }>({
    stopsKey: null,
    start: null,
    at: 0,
  })
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  // Skrivena stranica (<Activity>) ili odlazak: prekini zahtev i zaboravi ga,
  // da se po povratku pokrene ponovo.
  useEffect(() => {
    const last = lastRef
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = null
      if (controllerRef.current) {
        controllerRef.current.abort()
        controllerRef.current = null
        last.current = { stopsKey: null, start: null, at: 0 }
      }
    }
  }, [])

  const workerLat = worker?.latitude ?? null
  const workerLng = worker?.longitude ?? null

  useEffect(() => {
    if (stops.length === 0 || (stops.length < 2 && workerLat === null)) return

    const start = workerLat !== null && workerLng !== null ? { latitude: workerLat, longitude: workerLng } : null
    const last = lastRef.current
    const orderChanged = last.stopsKey !== stopsKey
    const movedFar =
      start !== null &&
      (last.start === null ||
        haversineMeters([start.latitude, start.longitude], [last.start.latitude, last.start.longitude]) >
          MOVE_THRESHOLD_M)
    // Prva GPS pozicija: linija odmah dobija deo od radnika do prve stanice.
    const startAppeared = start !== null && last.start === null
    const refreshAllowed = Date.now() - last.at >= MIN_REFRESH_MS
    if (!orderChanged && !startAppeared && !(movedFar && refreshAllowed)) return

    lastRef.current = { stopsKey, start, at: Date.now() }
    if (timerRef.current) clearTimeout(timerRef.current)
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller

    const points: [number, number][] = [
      ...(start ? [[start.latitude, start.longitude] as [number, number]] : []),
      ...stops.map((stop) => [stop.latitude, stop.longitude] as [number, number]),
    ].slice(0, MAX_POINTS)

    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void fetchLine(points, controller.signal).then((result) => {
        if (!result || controller.signal.aborted) return
        if (controllerRef.current === controller) controllerRef.current = null
        setLine(result)
      })
    }, DEBOUNCE_MS)
  }, [stops, stopsKey, workerLat, workerLng])

  if (stops.length === 0 || (stops.length < 2 && worker === null)) return null
  return line
}

