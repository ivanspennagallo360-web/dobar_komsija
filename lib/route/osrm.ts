import 'server-only'

import { cacheLife } from 'next/cache'

import type { LatLng } from './geo'

// Vreme vožnje i geometrija puta preko OSRM-a, samo na serveru.
// Javni server (router.project-osrm.org) traži: najviše 1 zahtev u sekundi,
// identifikujući User-Agent i atribuciju na mapi. OSRM_URL omogućava drugi server.
//
// Ne koristi se OSRM `trip`: otvorenu rutu sa slobodnim krajem ne podržava
// (roundtrip=false radi samo sa fiksnim krajem). Redosled računa lib/route/optimize.ts.

const BASE_URL = (process.env.OSRM_URL?.trim() || 'https://router.project-osrm.org').replace(/\/+$/, '')
const USER_AGENT = 'DobarKomsija/0.1'
const MIN_INTERVAL_MS = 1100

// ---------------------------------------------------------------------------
// Red čekanja: jedan zahtev u isto vreme, najmanje ~1 s između zahteva.
// Matrica (optimizacija, radnik čeka) ide ispred linija rute koje čekaju i ima
// kraći rok; linija se samo crta, pa može da sačeka.
//
// Red važi samo unutar jednog serverskog procesa. Na Vercel-u svaka instanca ima
// svoj red, pa dve instance mogu da pošalju zahtev u istoj sekundi. Za jednog
// radnika je to prihvatljivo; za više radnika treba sopstveni server (OSRM_URL).
// ---------------------------------------------------------------------------

type Lane = 'matrix' | 'line'

const TIMEOUT_MS: Record<Lane, number> = { matrix: 4000, line: 6000 }
/** Najviše zahteva koji čekaju, po vrsti; preko toga zahtev odmah pada (rezervni proračun). */
const MAX_WAITING: Record<Lane, number> = { matrix: 2, line: 3 }

type Job = { lane: Lane; run: () => Promise<void> }

const waiting: Job[] = []
let running = false
let lastRequestAt = 0

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function drain() {
  if (running) return
  running = true
  try {
    while (waiting.length > 0) {
      const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now()
      if (wait > 0) await sleep(wait)
      // Prvi u redu posle čekanja: matrica koja je stigla u međuvremenu je već ispred linija.
      const job = waiting.shift()!
      lastRequestAt = Date.now()
      await job.run()
    }
  } finally {
    running = false
  }
}

function throttled<T>(lane: Lane, task: () => Promise<T>): Promise<T> {
  if (waiting.filter((job) => job.lane === lane).length >= MAX_WAITING[lane]) {
    return Promise.reject(new Error('Previše OSRM zahteva u redu čekanja'))
  }
  return new Promise<T>((resolve, reject) => {
    // run nikad ne baca: ishod ide pozivaocu, a red nastavlja dalje.
    const job: Job = { lane, run: () => task().then(resolve, reject) }
    if (lane === 'matrix') {
      const firstLine = waiting.findIndex((item) => item.lane === 'line')
      waiting.splice(firstLine === -1 ? waiting.length : firstLine, 0, job)
    } else {
      waiting.push(job)
    }
    void drain()
  })
}

async function request(lane: Lane, path: string): Promise<Record<string, unknown>> {
  return throttled(lane, async () => {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS[lane]),
    })
    if (!response.ok) throw new Error(`OSRM je vratio ${response.status}`)
    const data = (await response.json()) as Record<string, unknown>
    if (data.code !== 'Ok') throw new Error(`OSRM: ${String(data.code)}`)
    return data
  })
}

/** Decimale početne tačke matrice: 3 decimale su ~100 m. */
const START_DECIMALS = 3

/**
 * 'lng,lat;lng,lat…' sa 5 decimala (~1 m). Prva tačka može da ima manje decimala
 * (startDecimals), jer je putanja i ključ keša.
 */
function coordinatePath(points: readonly LatLng[], startDecimals = 5): string {
  return points
    .map(([lat, lng], index) => {
      const decimals = index === 0 ? startDecimals : 5
      return `${lng.toFixed(decimals)},${lat.toFixed(decimals)}`
    })
    .join(';')
}

// ---------------------------------------------------------------------------
// Keširan poziv (čista funkcija ulaza, bez kolačića). Greška se baca, pa se ne kešira.
// ---------------------------------------------------------------------------

async function fetchDurationTable(path: string): Promise<(number | null)[][]> {
  'use cache'
  cacheLife('days')

  const data = await request(
    'matrix',
    `/table/v1/driving/${path}?annotations=duration&fallback_speed=8.33&fallback_coordinate=snapped`,
  )
  const durations = data.durations
  if (!Array.isArray(durations)) throw new Error('OSRM nije vratio matricu')
  return durations as (number | null)[][]
}

/**
 * Matrica vremena vožnje u sekundama; null za par koji OSRM ne može da poveže.
 * Početak (GPS radnika) je zaokružen na ~100 m: sa punom preciznošću ključ keša bi
 * bio nov posle svakog pomeranja od par metara. Za redosled stanica ta razlika ne znači.
 */
export async function durationMatrix(points: readonly LatLng[]): Promise<(number | null)[][]> {
  const matrix = await fetchDurationTable(coordinatePath(points, START_DECIMALS))
  if (matrix.length !== points.length) throw new Error('OSRM matrica nema dobru veličinu')
  return matrix
}

/**
 * Geometrija puta kroz tačke redom, kao [lat, lng]. Bez keša: linija počinje od
 * trenutne pozicije radnika, pa bi se isti ključ retko ponovio.
 */
export async function routeGeometry(points: readonly LatLng[]): Promise<[number, number][]> {
  const data = await request(
    'line',
    `/route/v1/driving/${coordinatePath(points)}?overview=full&geometries=geojson&steps=false`,
  )
  const routes = data.routes as Array<{ geometry?: { coordinates?: [number, number][] } }> | undefined
  const coordinates = routes?.[0]?.geometry?.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) throw new Error('OSRM nije vratio rutu')
  // GeoJSON je [lng, lat]; Leaflet traži [lat, lng].
  return coordinates.map(([lng, lat]) => [lat, lng])
}
