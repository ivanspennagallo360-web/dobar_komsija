'use client'

import { useEffect, useEffectEvent, useRef, useTransition } from 'react'

import { prepareTodayAction } from '@/app/actions/pickups'
import { callAction } from '@/lib/call-action'
import { todayInBelgrade } from '@/lib/dates'

const CHECK_INTERVAL_MS = 60_000

/**
 * Priprema današnjeg dana kad ga cron još nije pripremio (ili je počeo novi dan).
 * Proverava pri otvaranju, pri povratku u tab i na svakih 60 s.
 * Najviše jedan zahtev po danu; posle greške (i kad nema interneta) pokušava ponovo
 * na sledećoj proveri. Greška ne sme da ode u error boundary: to bi zamenilo ceo ekran.
 * Vraća true dok priprema traje.
 */
export function useEnsureToday(day: string, prepared: boolean): boolean {
  const [preparing, startTransition] = useTransition()
  const requestedForRef = useRef<string | null>(null)

  const ensure = useEffectEvent(() => {
    const today = todayInBelgrade()
    if (today === day && prepared) return
    if (requestedForRef.current === today) return
    requestedForRef.current = today

    startTransition(async () => {
      const result = await callAction(() => prepareTodayAction(), { ok: false, message: '' })
      if (!result.ok && requestedForRef.current === today) requestedForRef.current = null
    })
  })

  useEffect(() => {
    const interval = window.setInterval(() => ensure(), CHECK_INTERVAL_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') ensure()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Pri otvaranju i kad stignu podaci za novi dan: proveri odmah.
  useEffect(() => {
    ensure()
  }, [day, prepared])

  return preparing
}
