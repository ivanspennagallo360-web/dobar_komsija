import 'server-only'

import { cacheLife } from 'next/cache'

import { normalizeForSearch } from '@/lib/search'
import { KG_VIEWBOX, isWithinKragujevac } from './bounds'

// Geokodiranje adresa preko Nominatim-a (OpenStreetMap), samo na serveru.
// Pravila korišćenja: https://operations.osmfoundation.org/policies/nominatim/
// - identifikujući User-Agent
// - najviše jedan zahtev u sekundi (interni red čekanja)
// - rezultati se keširaju, bez autocomplete-a

export type GeocodeLevel = 'house' | 'street' | 'settlement'

export type GeocodeResult =
  | {
      status: 'found'
      latitude: number
      longitude: number
      accuracy: 'exact' | 'approximate'
      level: GeocodeLevel
      label: string
    }
  | { status: 'not_found' }
  | { status: 'error' }

type FoundResult = Extract<GeocodeResult, { status: 'found' }>

type NominatimPlace = {
  lat: string
  lon: string
  category?: string
  type?: string
  addresstype?: string
  name?: string
  address?: Record<string, string | undefined>
}

const ENDPOINT = 'https://nominatim.openstreetmap.org/search'
const MIN_INTERVAL_MS = 1100
const TIMEOUT_MS = 8000
/** Najviše zahteva u redu čekanja; preko toga se odmah vraća greška umesto čekanja. */
const MAX_QUEUED = 5

const SETTLEMENT_TYPES = new Set([
  'city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood',
  'isolated_dwelling', 'locality', 'municipality', 'city_district',
])

// ---------------------------------------------------------------------------
// Red čekanja: najmanje ~1 s između zahteva ka Nominatim-u
// ---------------------------------------------------------------------------

let queue: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0
let queued = 0

function throttled<T>(task: () => Promise<T>): Promise<T> {
  // Ograničen red: niz zahteva ne može da napravi beskonačan red i čekanje od više minuta.
  if (queued >= MAX_QUEUED) {
    return Promise.reject(new Error('Previše zahteva za geokodiranje u redu čekanja'))
  }
  queued++
  const run = queue.then(async () => {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now()
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    lastRequestAt = Date.now()
    return task()
  })
  queue = run.catch(() => undefined)
  return run.finally(() => {
    queued--
  })
}

function userAgent(): string {
  const contact = process.env.NOMINATIM_CONTACT?.trim()
  return contact ? `DobarKomsija/0.1 (${contact})` : 'DobarKomsija/0.1'
}

/** Jedan zahtev; baca grešku ako servis ne odgovori kako treba. */
async function search(query: string): Promise<NominatimPlace[]> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '3',
    countrycodes: 'rs',
    viewbox: KG_VIEWBOX,
    bounded: '1',
    'accept-language': 'sr-Latn',
    q: query,
  })

  return throttled(async () => {
    const response = await fetch(`${ENDPOINT}?${params}`, {
      headers: { 'User-Agent': userAgent(), Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`Nominatim je vratio ${response.status}`)
    const data: unknown = await response.json()
    if (!Array.isArray(data)) throw new Error('Nominatim je vratio neočekivan odgovor')
    return data as NominatimPlace[]
  })
}

// ---------------------------------------------------------------------------
// Tumačenje rezultata
// ---------------------------------------------------------------------------

function levelOf(place: NominatimPlace): GeocodeLevel {
  if (place.address?.house_number) return 'house'
  if (place.category === 'highway' || place.addresstype === 'road') return 'street'
  if (place.category === 'place' || SETTLEMENT_TYPES.has(place.addresstype ?? '')) {
    return 'settlement'
  }
  // Zgrade, ustanove i sl. bez kućnog broja: tretiramo kao ulicu (približno).
  return 'street'
}

function settlementName(address: NominatimPlace['address']): string | undefined {
  return (
    address?.city ??
    address?.town ??
    address?.village ??
    address?.hamlet ??
    address?.suburb ??
    address?.municipality
  )
}

function labelOf(place: NominatimPlace, level: GeocodeLevel): string {
  const address = place.address ?? {}
  const settlement = settlementName(address)
  const street = address.road ?? address.pedestrian ?? address.square ?? place.name
  const parts =
    level === 'house'
      ? [[street, address.house_number].filter(Boolean).join(' '), settlement]
      : level === 'street'
        ? [street, settlement]
        : [settlement ?? place.name]
  return parts.filter(Boolean).join(', ') || place.name || 'Pronađena lokacija'
}

function isInside(place: NominatimPlace): boolean {
  return isWithinKragujevac(Number(place.lat), Number(place.lon))
}

function toResult(place: NominatimPlace): FoundResult {
  const level = levelOf(place)
  return {
    status: 'found',
    latitude: Number(place.lat),
    longitude: Number(place.lon),
    accuracy: level === 'house' ? 'exact' : 'approximate',
    level,
    label: labelOf(place, level),
  }
}

// Delovi adrese u kojima se traži naziv naselja (ne opština „Grad Kragujevac“).
const SETTLEMENT_FIELDS = [
  'city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood',
  'city_district', 'isolated_dwelling', 'locality',
] as const

/**
 * Da li je rezultat u traženom naselju. Nominatim ume da pogodi naselje preko
 * poštanskog broja, pa „Glavna, Grošnica“ vrati ulicu u susednom selu.
 */
function isInSettlement(place: NominatimPlace, settlement: string): boolean {
  if (!settlement) return true
  const wanted = normalizeForSearch(settlement)
  return SETTLEMENT_FIELDS.some((field) => {
    const value = place.address?.[field]
    return value !== undefined && normalizeForSearch(value) === wanted
  })
}

const LEVEL_RANK: Record<GeocodeLevel, number> = { house: 0, street: 1, settlement: 2 }

/** Najprecizniji rezultat (kućni broj, pa ulica, pa naselje). */
function mostPrecise(places: NominatimPlace[]): FoundResult | null {
  const results = places.map(toResult)
  results.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level])
  return results[0] ?? null
}

function capitalizeWords(text: string): string {
  return text.replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toUpperCase())
}

/** Centar naselja: prednost imaju mesta i administrativne granice, pa ostalo (npr. stanica). */
function settlementCenter(places: NominatimPlace[], settlement: string): FoundResult | null {
  const isPlace = (place: NominatimPlace) => place.category === 'place' || place.category === 'boundary'
  const best = places.find(isPlace) ?? places[0]
  if (!best) return null
  return {
    status: 'found',
    latitude: Number(best.lat),
    longitude: Number(best.lon),
    accuracy: 'approximate',
    level: 'settlement',
    label: (isPlace(best) && best.name) || capitalizeWords(settlement),
  }
}

// ---------------------------------------------------------------------------
// Javni API
// ---------------------------------------------------------------------------

function normalizeInput(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim()
}

/**
 * Lanac pokušaja (najviše 2 zahteva), sve unutar granica Grada Kragujevca:
 * 1. „ulica i broj, naselje“ → tačno (ima kućni broj) ili približno (ulica),
 *    ali samo ako je rezultat u traženom naselju
 * 2. „naselje“ → centar naselja, približno
 * 3. rezultat iz 1. koji nije u traženom naselju (bolje išta nego ništa; vidi se u nazivu)
 * 4. ništa → not_found
 */
async function lookup(address: string, settlement: string): Promise<GeocodeResult> {
  'use cache'

  const first = (await search(settlement ? `${address}, ${settlement}` : address)).filter(isInside)
  const inSettlement = mostPrecise(first.filter((place) => isInSettlement(place, settlement)))
  if (inSettlement) {
    cacheLife('days')
    return inSettlement
  }

  if (settlement) {
    const center = settlementCenter((await search(settlement)).filter(isInside), settlement)
    if (center) {
      cacheLife('days')
      return center
    }
  }

  const elsewhere = mostPrecise(first)
  if (elsewhere) {
    cacheLife('days')
    return { ...elsewhere, accuracy: 'approximate' }
  }

  // Adresa se može dodati u OSM, pa „nije nađeno“ čuvamo kraće.
  cacheLife('hours')
  return { status: 'not_found' }
}

export async function geocodeAddress(address: string, settlement: string): Promise<GeocodeResult> {
  const normalizedAddress = normalizeInput(address)
  const normalizedSettlement = normalizeInput(settlement)
  if (normalizedAddress.length < 3) return { status: 'not_found' }

  try {
    // Ključ keša je normalizovana adresa; greške se ne keširaju (bacaju se).
    return await lookup(normalizedAddress.toLowerCase(), normalizedSettlement.toLowerCase())
  } catch (error) {
    console.error('Geokodiranje nije uspelo:', error)
    return { status: 'error' }
  }
}
