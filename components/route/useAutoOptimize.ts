'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useEffectEvent, useTransition } from 'react'

import { resolveStartPoint, type StartPoint } from '@/lib/geolocation/store'
import type { OptimizeInput } from '@/lib/pickups/schema'
import type { OptimizeResult, TodayRoute } from '@/lib/pickups/types'

export type OptimizeMode = 'auto' | 'manual'

// Dani za koje je automatska optimizacija pokrenuta ('auto') ili je radnik ručno
// promenio redosled ('manual'). Zajedničko za mapu i Danas: najviše jedan automatski
// zahtev u isto vreme. Neuspela automatska optimizacija briše dan, pa se ponavlja kad se
// ekran sledeći put prikaže. Baza je druga zaštita (save_optimized_route ne pregazi
// ručni redosled).
const handledDays = new Map<string, OptimizeMode>()

export function markManualOrder(day: string) {
  handledDays.set(day, 'manual')
}

/** Koliko se čeka na prvi GPS signal pre poslednje poznate pozicije / centra. */
const GPS_WAIT_MS = 8000

const OFFLINE_RESULT: OptimizeResult = { ok: false, message: 'Ruta nije optimizovana. Proveri internet vezu.' }

function isOptimizeResult(value: unknown): value is OptimizeResult {
  if (typeof value !== 'object' || value === null || !('ok' in value)) return false
  return value.ok === true ? 'applied' in value && 'routing' in value : 'message' in value
}

/**
 * Optimizacija preko Route Handler-a (ne Server Action), da čekanje na OSRM ne
 * zadrži promene statusa. Greške (i kad nema interneta) postaju { ok: false }.
 */
async function requestOptimization(start: StartPoint, mode: OptimizeMode): Promise<OptimizeResult> {
  const body: OptimizeInput = { start, mode }
  try {
    const response = await fetch('/api/ruta/optimizacija', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data: unknown = await response.json().catch(() => null)
    if (isOptimizeResult(data)) return data
    return { ok: false, message: 'Ruta nije optimizovana. Pokušaj ponovo.' }
  } catch {
    return OFFLINE_RESULT
  }
}

/**
 * Automatska optimizacija kad se dan prvi put otvori (redosled još nije postavljen i
 * ima bar 2 stanice sa lokacijom; posle greške ponovo pri sledećem prikazu ekrana),
 * i ručno „Optimizuj ponovo“.
 */
export function useAutoOptimize(
  route: TodayRoute,
  locatedPendingCount: number,
  onDone: (result: OptimizeResult, mode: OptimizeMode) => void,
) {
  const router = useRouter()
  const [optimizing, startTransition] = useTransition()
  const day = route.day

  const optimize = useCallback(
    (mode: OptimizeMode) => {
      startTransition(async () => {
        const start = await resolveStartPoint(GPS_WAIT_MS)
        const result = await requestOptimization(start, mode)
        // Ponovo sledeći put, osim ako je radnik u međuvremenu sam promenio redosled.
        if (mode === 'auto' && !result.ok && handledDays.get(day) === 'auto') handledDays.delete(day)
        // Route Handler ne vraća sveže podatke kao Server Action: novi redosled donosi refresh.
        if (result.ok && result.applied) router.refresh()
        onDone(result, mode)
      })
    },
    [day, onDone, router],
  )

  const shouldAuto =
    route.routeDay.prepared && route.routeDay.orderedAt === null && locatedPendingCount >= 2

  const runAuto = useEffectEvent(() => optimize('auto'))

  useEffect(() => {
    if (!shouldAuto || handledDays.has(day)) return
    handledDays.set(day, 'auto')
    runAuto()
  }, [shouldAuto, day])

  const optimizeManually = useCallback(() => optimize('manual'), [optimize])

  return { optimizing, optimize: optimizeManually }
}
