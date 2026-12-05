import 'server-only'

import { todayInBelgrade } from '@/lib/dates'
import { KG_CENTER, isWithinKragujevac } from '@/lib/geocoding/bounds'
import { pickupErrorMessage } from '@/lib/pickups/errors'
import { compareStops } from '@/lib/pickups/optimistic'
import type { OptimizeRequest } from '@/lib/pickups/schema'
import type { OptimizeResult, RoutingSource } from '@/lib/pickups/types'
import { createClient } from '@/lib/supabase/server'
import { straightLineMatrix, type LatLng } from './geo'
import { solveOpenPath } from './optimize'
import { durationMatrix } from './osrm'

/** OSRM matrica (2–100 tačaka, sa početkom); nedostupni parovi dobijaju procenu. */
const MAX_OSRM_POINTS = 100

type Row = {
  id: string
  client_id: string
  route_position: number | null
  planned_date: string
  created_at: string
  client: { latitude: number | null; longitude: number | null }
}

/** Odvozi istog klijenta su jedna stanica (jedna tačka), redom kao do sada. */
function groupByClient(rows: Row[]): Row[][] {
  const groups = new Map<string, Row[]>()
  for (const row of [...rows].sort(compareStops)) {
    const group = groups.get(row.client_id)
    if (group) group.push(row)
    else groups.set(row.client_id, [row])
  }
  return [...groups.values()]
}

/**
 * Optimizacija današnje rute od početne tačke (poziva je POST /api/ruta/optimizacija).
 * Stanice se uvek čitaju iz baze (spiskovima iz browsera se ne veruje). Usluge istog
 * klijenta su jedna stanica i ostaju jedna za drugom. Stanice bez lokacije idu na kraj,
 * istim redom kao do sada. Automatska optimizacija ne pregazi ručni redosled
 * (proverava save_optimized_route).
 */
export async function optimizeTodayRoute({ start: requested, mode }: OptimizeRequest): Promise<OptimizeResult> {
  const start = isWithinKragujevac(requested.latitude, requested.longitude)
    ? requested
    : { latitude: KG_CENTER[0], longitude: KG_CENTER[1], source: 'default' as const }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('pickups')
    .select('id, client_id, route_position, planned_date, created_at, client:clients!inner(latitude, longitude)')
    .eq('scheduled_date', todayInBelgrade())
    .eq('status', 'pending')
    .is('client.archived_at', null)

  if (error) {
    console.error('optimize (učitavanje):', error)
    return { ok: false, message: 'Ruta nije optimizovana. Proveri internet vezu.' }
  }

  const stops = groupByClient(data)
  const located = stops.filter(([row]) => row.client.latitude !== null && row.client.longitude !== null)
  const unlocated = stops.filter(([row]) => row.client.latitude === null || row.client.longitude === null)

  // null: 0–1 stanica sa lokacijom, redosled se ne računa (ni OSRM ni vazdušna linija).
  let routing: RoutingSource | null = null
  let orderedLocated = located

  if (located.length >= 2) {
    routing = 'osrm'
    const points: LatLng[] = [
      [start.latitude, start.longitude],
      ...located.map(([row]) => [row.client.latitude!, row.client.longitude!] as const),
    ]
    const fallback = straightLineMatrix(points)
    let matrix = fallback

    if (points.length <= MAX_OSRM_POINTS) {
      try {
        const osrm = await durationMatrix(points)
        matrix = osrm.map((row, i) =>
          row.map((value, j) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback[i][j])),
        )
      } catch (osrmError) {
        console.error('OSRM matrica nije dostupna, računam po vazdušnoj liniji:', osrmError)
        routing = 'straight_line'
      }
    } else {
      routing = 'straight_line'
    }

    orderedLocated = solveOpenPath(matrix)
      .slice(1)
      .map((index) => located[index - 1])
  }

  const ids = [...orderedLocated, ...unlocated].flatMap((group) => group.map((row) => row.id))
  const { data: applied, error: saveError } = await supabase.rpc('save_optimized_route', {
    p_ids: ids,
    p_start_lat: start.latitude,
    p_start_lng: start.longitude,
    p_start_source: start.source,
    // Bez vrednosti baza upisuje null (podrazumevana vrednost parametra).
    p_routing_source: routing ?? undefined,
    p_auto: mode === 'auto',
  })

  if (saveError) {
    console.error('save_optimized_route:', saveError)
    return { ok: false, message: pickupErrorMessage(saveError.code, 'Ruta nije sačuvana. Pokušaj ponovo.') }
  }

  return { ok: true, applied: applied === true, routing }
}
