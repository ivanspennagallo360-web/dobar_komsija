'use client'

import { useRouter } from 'next/navigation'
import { useOffline } from 'next/offline'
import { useEffect } from 'react'

import { getOutbox, pendingCount } from '@/lib/offline/outbox'
import { flushOutbox, resetSyncBackoff, setSyncRefresh } from '@/lib/offline/sync'

const INTERVAL_MS = 30_000

/**
 * Šalje red izmena u pozadini (bez prikaza): pri pokretanju, kad se veza vrati, pri
 * povratku u aplikaciju i na 30 s dok red nije prazan. Posle slanja osvežava podatke.
 */
export function OutboxSync() {
  const router = useRouter()
  const offline = useOffline()

  useEffect(() => {
    setSyncRefresh(() => router.refresh())
    return () => setSyncRefresh(null)
  }, [router])

  useEffect(() => {
    const onOnline = () => {
      resetSyncBackoff()
      void flushOutbox()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void flushOutbox()
    }
    const interval = window.setInterval(() => {
      if (pendingCount(getOutbox()) > 0) void flushOutbox()
    }, INTERVAL_MS)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Pri pokretanju, i kad Next potvrdi da je veza ponovo tu.
  useEffect(() => {
    if (offline) return
    resetSyncBackoff()
    void flushOutbox()
  }, [offline])

  return null
}
