'use client'

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'

import { clientDisplayName } from '@/lib/clients/format'
import { todayInBelgrade } from '@/lib/dates'
import { PICKUP_STATUS_LABELS } from '@/lib/labels'
import {
  applyOutbox,
  enqueueOrder,
  enqueueStatus,
  getOutbox,
  getServerOutbox,
  pendingCount,
  pruneSent,
  subscribeToOutbox,
} from '@/lib/offline/outbox'
import { getRouteSnapshot, getServerRouteSnapshot, subscribeToRouteSnapshot } from '@/lib/offline/snapshot'
import { flushOutbox, subscribeToSyncErrors } from '@/lib/offline/sync'
import { deriveRoute, expandStopOrder, groupStops } from '@/lib/pickups/optimistic'
import type { RouteStop, SkipReason, TodayRoute, VisibleStatus } from '@/lib/pickups/types'
import { markManualOrder } from './useAutoOptimize'

export type StatusChange = {
  status: VisibleStatus
  skipReason?: SkipReason | null
  skipNote?: string | null
}

/** Promena statusa jedne usluge (id odvoza). */
export type ServiceChange = StatusChange & { id: string }

function subscribeToMinute(onChange: () => void) {
  const interval = window.setInterval(onChange, 30_000)
  return () => window.clearInterval(interval)
}

function getServerToday(): string | null {
  return null
}

/** Promene statusa za sve usluge stanice na čekanju (npr. „Odvezeno“). */
export function pendingChanges(stop: RouteStop, change: StatusChange): ServiceChange[] {
  return stop.services.filter((service) => service.status === 'pending').map((service) => ({ ...change, id: service.id }))
}

/** Stanje usluga pre promene, za „Poništi“. */
export function previousChanges(stop: RouteStop, changes: ServiceChange[]): ServiceChange[] {
  const result: ServiceChange[] = []
  for (const change of changes) {
    const service = stop.services.find((item) => item.id === change.id)
    if (!service) continue
    result.push({ id: service.id, status: service.status, skipReason: service.skip_reason, skipNote: service.skip_note })
  }
  return result
}

/** Poruka posle promene, npr. „Odvezeno: Petar Petrović“ ili „Preskočeno: Pekara (Krupni otpad)“. */
export function statusMessage(stop: RouteStop, changes: ServiceChange[]): string {
  const name = clientDisplayName(stop.client)
  const status = changes[0]?.status ?? 'pending'
  const partial = stop.services.length > 1 && changes.length < stop.services.length
  const services = partial
    ? ` (${changes
        .map((change) => stop.services.find((service) => service.id === change.id)?.service_type.name)
        .filter(Boolean)
        .join(', ')})`
    : ''
  return status === 'pending'
    ? `Vraćeno na čekanje: ${name}${services}`
    : `${PICKUP_STATUS_LABELS[status]}: ${name}${services}`
}

/**
 * Današnji odvozi za mapu i Danas, grupisani po klijentu (jedna stanica po klijentu).
 *
 * Osnova je noviji od dva izvora: podaci sa servera ili snimak sa uređaja
 * (lib/offline/snapshot.ts). Na nju se redom primenjuju izmene iz reda
 * (lib/offline/outbox.ts), pa označavanje radi i bez interneta; red se šalje sam.
 */
export function useRouteStops(route: TodayRoute, onError: (message: string) => void) {
  const outbox = useSyncExternalStore(subscribeToOutbox, getOutbox, getServerOutbox)
  const snapshot = useSyncExternalStore(subscribeToRouteSnapshot, getRouteSnapshot, getServerRouteSnapshot)
  const today = useSyncExternalStore(subscribeToMinute, todayInBelgrade, getServerToday)

  const base = snapshot && snapshot.route.loadedAt > route.loadedAt ? snapshot.route : route

  const pickups = useMemo(() => applyOutbox(base.pickups, outbox, base.day), [base, outbox])
  const stops = useMemo(() => groupStops(pickups), [pickups])
  const derived = useMemo(() => deriveRoute(stops), [stops])

  // Poslate izmene koje su već u podacima sa servera izlaze iz reda.
  useEffect(() => {
    pruneSent(base.loadedAt)
  }, [base.loadedAt])

  // Izmene koje server nije prihvatio (npr. odvoz je u međuvremenu promenjen).
  useEffect(() => subscribeToSyncErrors(onError), [onError])

  const setStatus = useCallback(
    (changes: ServiceChange[]) => {
      if (changes.length === 0) return
      const day = todayInBelgrade()
      let failed = false
      for (const change of changes) {
        const skipped = change.status === 'skipped'
        const op = enqueueStatus(
          {
            id: change.id,
            status: change.status,
            skipReason: skipped ? (change.skipReason ?? null) : null,
            skipNote: skipped ? change.skipNote?.trim() || null : null,
          },
          day,
        )
        if (!op) failed = true
      }
      if (failed) onError('Promena nije sačuvana. Za preskočen odvoz izaberi razlog.')
      void flushOutbox()
    },
    [onError],
  )

  const reorder = useCallback(
    (stopIds: string[]) => {
      // Ručni redosled ima prednost: automatska optimizacija se više ne pokreće danas.
      markManualOrder(base.day)
      const ids = expandStopOrder(stopIds, stops)
      if (ids.length === 0) return
      if (!enqueueOrder(ids, todayInBelgrade())) {
        onError('Redosled nije sačuvan.')
        return
      }
      void flushOutbox()
    },
    [base.day, onError, stops],
  )

  return {
    stops,
    ...derived,
    setStatus,
    reorder,
    /** Dan prikazanih podataka. */
    day: base.day,
    /** Prikazani su podaci od ranijeg dana (bez interneta posle ponoći). */
    staleDay: today !== null && base.day !== today,
    /** Izmene koje još nisu poslate. */
    unsentCount: pendingCount(outbox),
  }
}
