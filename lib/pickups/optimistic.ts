import { daysBetweenIso } from '@/lib/dates'
import type { FinalStatus, RoutePickup, RouteStop, SkipReason, VisibleStatus } from './types'

// Prikaz današnje rute: izmene iz reda (lib/offline/outbox.ts) nad podacima sa servera,
// pa grupisanje usluga istog klijenta u jednu stanicu.
// Redosled je isti kao u bazi (set_route_order): route_position (null na kraju),
// pa planirani datum, pa vreme nastanka, pa id.

export type RouteAction =
  | {
      type: 'status'
      /** Id odvoza (usluge), ne stanice. */
      id: string
      status: VisibleStatus
      skipReason: SkipReason | null
      skipNote: string | null
      /** Vreme označavanja (ISO), za prikaz u listi Urađeno. */
      at: string
    }
  /** Ceo redosled odvoza na čekanju (id-jevi odvoza). */
  | { type: 'order'; ids: string[] }

type Orderable = { id: string; route_position: number | null; planned_date: string; created_at: string }

export function compareStops(a: Orderable, b: Orderable): number {
  const pa = a.route_position ?? Number.POSITIVE_INFINITY
  const pb = b.route_position ?? Number.POSITIVE_INFINITY
  if (pa !== pb) return pa - pb
  if (a.planned_date !== b.planned_date) return a.planned_date < b.planned_date ? -1 : 1
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export function routeReducer(pickups: RoutePickup[], action: RouteAction): RoutePickup[] {
  switch (action.type) {
    case 'status':
      return pickups.map((pickup) =>
        pickup.id === action.id
          ? {
              ...pickup,
              status: action.status,
              skip_reason: action.status === 'skipped' ? action.skipReason : null,
              skip_note: action.status === 'skipped' ? action.skipNote : null,
              cancel_reason: action.status === 'cancelled' ? 'client' : null,
              completed_at: action.status === 'pending' ? null : action.at,
            }
          : pickup,
      )
    case 'order': {
      // Isto kao set_route_order: prvo traženi redom, pa ostali po dosadašnjem redu.
      const pending = pickups.filter((pickup) => pickup.status === 'pending').sort(compareStops)
      const requested = new Map<string, number>()
      action.ids.forEach((id, index) => {
        if (!requested.has(id)) requested.set(id, index)
      })
      const ordered = [
        ...pending
          .filter((pickup) => requested.has(pickup.id))
          .sort((a, b) => requested.get(a.id)! - requested.get(b.id)!),
        ...pending.filter((pickup) => !requested.has(pickup.id)),
      ]
      const positions = new Map(ordered.map((pickup, index) => [pickup.id, index + 1]))
      return pickups.map((pickup) =>
        positions.has(pickup.id) ? { ...pickup, route_position: positions.get(pickup.id)! } : pickup,
      )
    }
  }
}

/** Kad su sve usluge stanice završene različito, prikazuje se prvi od ovih statusa. */
const DONE_PRIORITY: readonly FinalStatus[] = ['skipped', 'picked_up', 'no_garbage', 'cancelled']

/** Usluge istog klijenta postaju jedna stanica. */
export function groupStops(pickups: RoutePickup[]): RouteStop[] {
  const byClient = new Map<string, RoutePickup[]>()
  for (const pickup of pickups) {
    const list = byClient.get(pickup.client.id)
    if (list) list.push(pickup)
    else byClient.set(pickup.client.id, [pickup])
  }

  const stops: RouteStop[] = []
  for (const [clientId, list] of byClient) {
    const pending = list.filter((pickup) => pickup.status === 'pending').sort(compareStops)
    const done = list
      .filter((pickup) => pickup.status !== 'pending')
      .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '') || compareStops(a, b))
    const services = [...pending, ...done]

    let status: VisibleStatus = 'pending'
    let shown: RoutePickup | undefined
    if (pending.length === 0) {
      status = DONE_PRIORITY.find((candidate) => done.some((pickup) => pickup.status === candidate)) ?? 'picked_up'
      shown = done.find((pickup) => pickup.status === status)
    }

    const relevant = pending.length > 0 ? pending : done
    const positions = pending.map((pickup) => pickup.route_position).filter((value) => value !== null)
    stops.push({
      id: clientId,
      client: services[0].client,
      services,
      status,
      route_position: positions.length > 0 ? Math.min(...positions) : null,
      planned_date: relevant.reduce((min, pickup) => (pickup.planned_date < min ? pickup.planned_date : min), relevant[0].planned_date),
      scheduled_date: services[0].scheduled_date,
      created_at: relevant.reduce((min, pickup) => (pickup.created_at < min ? pickup.created_at : min), relevant[0].created_at),
      completed_at: done[0]?.completed_at ?? null,
      skip_reason: shown?.skip_reason ?? null,
      skip_note: shown?.skip_note ?? null,
      cancel_reason: shown?.cancel_reason ?? null,
    })
  }
  return stops
}

/** Redosled stanica → redosled odvoza na čekanju (usluge iste stanice jedna za drugom). */
export function expandStopOrder(stopIds: string[], stops: RouteStop[]): string[] {
  const byId = new Map(stops.map((stop) => [stop.id, stop]))
  const ids: string[] = []
  for (const stopId of stopIds) {
    const stop = byId.get(stopId)
    if (!stop) continue
    for (const service of stop.services) {
      if (service.status === 'pending') ids.push(service.id)
    }
  }
  return ids
}

export type DerivedRoute = {
  /** Na čekanju, redom rute. */
  pending: RouteStop[]
  /** Završeni, poslednji označen prvi. */
  done: RouteStop[]
  /** Prva stanica na čekanju. */
  current: RouteStop | null
  total: number
  /** Redni broj stanice na čekanju (1 = trenutna); isti broj je na markeru i u listi. */
  sequence: Map<string, number>
}

export function deriveRoute(stops: RouteStop[]): DerivedRoute {
  const pending = stops.filter((stop) => stop.status === 'pending').sort(compareStops)
  const done = stops
    .filter((stop) => stop.status !== 'pending')
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '') || compareStops(a, b))
  return {
    pending,
    done,
    current: pending[0] ?? null,
    total: stops.length,
    sequence: new Map(pending.map((stop, index) => [stop.id, index + 1])),
  }
}

/** Koliko dana odvoz kasni (0 = na vreme). */
export function lateDays(stop: { planned_date: string; scheduled_date: string }): number {
  return Math.max(0, daysBetweenIso(stop.planned_date, stop.scheduled_date))
}

type Located<T extends { client: { latitude: number | null; longitude: number | null } }> = T & {
  client: T['client'] & { latitude: number; longitude: number }
}

export function hasLocation<T extends { client: { latitude: number | null; longitude: number | null } }>(
  stop: T,
): stop is Located<T> {
  return stop.client.latitude !== null && stop.client.longitude !== null
}

/** Usluge stanice na čekanju. */
export function pendingServices(stop: RouteStop): RoutePickup[] {
  return stop.services.filter((service) => service.status === 'pending')
}
