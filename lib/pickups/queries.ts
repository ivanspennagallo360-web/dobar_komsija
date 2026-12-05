import 'server-only'

import { z } from 'zod'

import { requireUser } from '@/lib/dal'
import { todayInBelgrade } from '@/lib/dates'
import { createClient } from '@/lib/supabase/server'
import { compareStops } from './optimistic'
import type {
  ClientHistory,
  HistoryPickup,
  RoutePickup,
  RoutingSource,
  StartSource,
  TodayRoute,
  UpcomingOneOff,
  UpcomingService,
} from './types'

// Upiti za odvoze. Kao i lib/clients/queries.ts: dinamički (bez 'use cache'),
// pozivaju se iza <Suspense> i svaki prvo proverava korisnika.
//
// Učitavanje nikad ne poziva prepare_today: izmene ne smeju biti sporedni efekat
// renderovanja. Dan priprema klijentski hook useEnsureToday preko Server Action.

const ROUTE_STOP_SELECT = `
  id, status, source, planned_date, scheduled_date, route_position, notes,
  skip_reason, skip_note, cancel_reason, completed_at, created_at,
  service_type:service_types(id, name),
  client:clients!inner(
    id, client_type, full_name, company_name, address, settlement, building_type,
    entrance, floor, apartment_number, entry_code, phone, notes,
    latitude, longitude, location_accuracy
  )
` as const

const START_SOURCES = new Set<string>(['gps', 'last_known', 'default'])
const ROUTING_SOURCES = new Set<string>(['osrm', 'straight_line'])

/**
 * Današnji odvozi (bez spojenih), sa podacima klijenta za panel, i stanje dana.
 * Odvozi arhiviranih klijenata se ne učitavaju: arhiviranje ih otkazuje, a na mapi i
 * u „Urađeno“ ne smeju da stoje kao „Otkazao klijent“.
 */
export async function getTodayRoute(): Promise<TodayRoute> {
  await requireUser()
  const supabase = await createClient()
  const day = todayInBelgrade()
  // Pre upita: podaci su sigurno noviji od svake izmene potvrđene pre ovog trenutka
  // (lib/offline/outbox.ts uklanja poslate izmene iz prikaza po ovom vremenu).
  const loadedAt = new Date().toISOString()

  const [stopsResult, dayResult] = await Promise.all([
    supabase
      .from('pickups')
      .select(ROUTE_STOP_SELECT)
      .eq('scheduled_date', day)
      .neq('status', 'merged')
      .is('client.archived_at', null),
    supabase
      .from('route_days')
      .select('prepared_at, ordered_at, optimized_at, start_source, routing_source')
      .eq('day', day)
      .maybeSingle(),
  ])

  if (stopsResult.error) throw new Error(`Učitavanje rute nije uspelo: ${stopsResult.error.message}`)
  if (dayResult.error) throw new Error(`Učitavanje rute nije uspelo: ${dayResult.error.message}`)

  const pickups: RoutePickup[] = []
  for (const row of stopsResult.data) {
    if (row.status === 'merged') continue
    pickups.push({ ...row, status: row.status })
  }
  pickups.sort(compareStops)

  const routeDay = dayResult.data
  return {
    day,
    pickups,
    loadedAt,
    routeDay: {
      prepared: Boolean(routeDay?.prepared_at),
      orderedAt: routeDay?.ordered_at ?? null,
      optimizedAt: routeDay?.optimized_at ?? null,
      startSource:
        routeDay?.start_source && START_SOURCES.has(routeDay.start_source)
          ? (routeDay.start_source as StartSource)
          : null,
      routingSource:
        routeDay?.routing_source && ROUTING_SOURCES.has(routeDay.routing_source)
          ? (routeDay.routing_source as RoutingSource)
          : null,
    },
  }
}

/** Jednokratni odvozi klijenta na čekanju, od danas nadalje. */
export async function getClientUpcomingOneOffs(clientId: string): Promise<UpcomingOneOff[]> {
  await requireUser()
  if (!z.guid().safeParse(clientId).success) return []

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('pickups')
    .select('id, scheduled_date, notes, service_type:service_types(id, name)')
    .eq('client_id', clientId)
    .eq('source', 'one_off')
    .eq('status', 'pending')
    .gte('scheduled_date', todayInBelgrade())
    .order('scheduled_date')
    .order('created_at')

  if (error) throw new Error(`Učitavanje zakazanih odvoza nije uspelo: ${error.message}`)
  return data
}

type AbsenceRange = { client_id: string; start_date: string; end_date: string }

/** Odsustva koja nisu završena pre `from` (za oznaku „Klijent je odsutan tog dana“). */
async function getAbsencesFrom(from: string): Promise<AbsenceRange[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('client_absences')
    .select('client_id, start_date, end_date')
    .gte('end_date', from)
  if (error) throw new Error(`Učitavanje odsustava nije uspelo: ${error.message}`)
  return data
}

function isAbsentOn(absences: AbsenceRange[], clientId: string, day: string): boolean {
  return absences.some((absence) => absence.client_id === clientId && absence.start_date <= day && day <= absence.end_date)
}

/** Jednokratne usluge na čekanju od danas nadalje (Predstojeće usluge), po datumu. */
export async function getUpcomingServices(): Promise<UpcomingService[]> {
  await requireUser()
  const supabase = await createClient()
  const today = todayInBelgrade()

  const [servicesResult, absences] = await Promise.all([
    supabase
      .from('pickups')
      .select(
        `id, scheduled_date, notes, reminded_at,
         service_type:service_types(id, name),
         client:clients!inner(id, client_type, full_name, company_name, address, settlement)`,
      )
      .eq('source', 'one_off')
      .eq('status', 'pending')
      .gte('scheduled_date', today)
      .is('client.archived_at', null)
      .order('scheduled_date')
      .order('created_at'),
    getAbsencesFrom(today),
  ])

  if (servicesResult.error) throw new Error(`Učitavanje usluga nije uspelo: ${servicesResult.error.message}`)
  return servicesResult.data.map((row) => ({
    ...row,
    absent: isAbsentOn(absences, row.client.id, row.scheduled_date),
  }))
}

const FINAL_STATUSES = ['picked_up', 'skipped', 'no_garbage', 'cancelled'] as const
/** Otkazivanja zbog arhive i otkazane jednokratne usluge ne ulaze u istoriju. */
const COUNTED_FILTER = 'status.neq.cancelled,cancel_reason.in.(client,absence)'

/**
 * Istorija klijenta: zbirovi (kao u Istoriji: bez spojenih, bez otkazivanja zbog arhive
 * i otkazanih jednokratnih) i poslednjih `limit` odvoza (null = svi), najnoviji prvi.
 */
export async function getClientHistory(clientId: string, limit: number | null = 10): Promise<ClientHistory | null> {
  await requireUser()
  if (!z.guid().safeParse(clientId).success) return null

  const supabase = await createClient()
  const today = todayInBelgrade()
  let listQuery = supabase
    .from('pickups')
    .select(
      'id, scheduled_date, source, status, skip_reason, skip_note, cancel_reason, completed_at, notes, service_type:service_types(id, name)',
    )
    .eq('client_id', clientId)
    .in('status', FINAL_STATUSES)
    .or(COUNTED_FILTER)
    .lte('scheduled_date', today)
    .order('scheduled_date', { ascending: false })
    .order('completed_at', { ascending: false, nullsFirst: false })
  if (limit !== null) listQuery = listQuery.limit(limit)

  const [listResult, totalsResult] = await Promise.all([
    listQuery,
    supabase
      .from('pickups')
      .select('status, scheduled_date')
      .eq('client_id', clientId)
      .in('status', FINAL_STATUSES)
      .or(COUNTED_FILTER)
      .lte('scheduled_date', today),
  ])
  if (listResult.error) throw new Error(`Učitavanje istorije nije uspelo: ${listResult.error.message}`)
  if (totalsResult.error) throw new Error(`Učitavanje istorije nije uspelo: ${totalsResult.error.message}`)

  const pickups: HistoryPickup[] = []
  for (const row of listResult.data) {
    if (row.status === 'pending' || row.status === 'merged') continue
    pickups.push({ ...row, status: row.status })
  }

  const totals = { picked_up: 0, no_garbage: 0, skipped: 0, cancelled: 0, last_picked_up: null as string | null }
  for (const row of totalsResult.data) {
    if (row.status === 'picked_up') {
      totals.picked_up++
      if (!totals.last_picked_up || row.scheduled_date > totals.last_picked_up) totals.last_picked_up = row.scheduled_date
    } else if (row.status === 'no_garbage') totals.no_garbage++
    else if (row.status === 'skipped') totals.skipped++
    else if (row.status === 'cancelled') totals.cancelled++
  }

  return { totals, pickups }
}
