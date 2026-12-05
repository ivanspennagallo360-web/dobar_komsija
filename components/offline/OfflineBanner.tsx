'use client'

import Link from 'next/link'
import { useOffline } from 'next/offline'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { Icon, Spinner, type IconName } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { pluralSr } from '@/lib/labels'
import { getOutbox, getServerOutbox, pendingCount, subscribeToOutbox } from '@/lib/offline/outbox'
import { getServerSyncState, getSyncState, subscribeToSyncState } from '@/lib/offline/sync'

/** „Šaljem izmene…“ se prikazuje tek kad slanje traje duže (inače bi traka treperila). */
const SLOW_SEND_MS = 1500
const SAVED_VISIBLE_MS = 3000

const TONES = {
  warning: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/30',
  info: 'bg-brand-50 text-brand-900 border-brand-200 dark:bg-brand-400/10 dark:text-brand-100 dark:border-brand-400/30',
  success:
    'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:border-emerald-500/30',
} as const

type Banner = { tone: keyof typeof TONES; icon: IconName | 'spinner'; text: string; login?: boolean }

function waitingText(count: number) {
  return `${count} ${pluralSr(count, ['izmena čeka', 'izmene čekaju', 'izmena čeka'])} slanje`
}

/** Traka o vezi i neposlatim izmenama, iznad sadržaja na svim stranicama. */
export function OfflineBanner() {
  const offline = useOffline()
  const outbox = useSyncExternalStore(subscribeToOutbox, getOutbox, getServerOutbox)
  const sync = useSyncExternalStore(subscribeToSyncState, getSyncState, getServerSyncState)
  const count = pendingCount(outbox)

  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!sync.sending) return
    const timer = window.setTimeout(() => setSlow(true), SLOW_SEND_MS)
    return () => {
      window.clearTimeout(timer)
      setSlow(false)
    }
  }, [sync.sending])

  const [savedHiddenFor, setSavedHiddenFor] = useState<number | null>(null)
  useEffect(() => {
    const recoveredAt = sync.recoveredAt
    if (recoveredAt === null) return
    const timer = window.setTimeout(() => setSavedHiddenFor(recoveredAt), SAVED_VISIBLE_MS)
    return () => window.clearTimeout(timer)
  }, [sync.recoveredAt])

  let banner: Banner | null = null
  if (sync.problem === 'unauthorized' && count > 0) {
    banner = {
      tone: 'warning',
      icon: 'alert',
      text: `Prijava je istekla. Prijavi se ponovo da se izmene pošalju (${waitingText(count)}).`,
      login: true,
    }
  } else if (offline || sync.problem === 'network') {
    banner = {
      tone: 'warning',
      icon: 'wifiOff',
      text: count > 0 ? `Nema interneta · ${waitingText(count)}` : 'Nema interneta · mapa i Danas rade i dalje',
    }
  } else if (count > 0 && sync.problem === 'server') {
    banner = { tone: 'warning', icon: 'cloudUp', text: `Server ne odgovara · ${waitingText(count)}. Pokušavam ponovo…` }
  } else if (count > 0 && slow) {
    banner = { tone: 'info', icon: 'spinner', text: 'Šaljem izmene…' }
  } else if (count === 0 && sync.recoveredAt !== null && savedHiddenFor !== sync.recoveredAt) {
    banner = { tone: 'success', icon: 'check', text: 'Sve je sačuvano.' }
  }

  return (
    <div role="status" aria-live="polite" className="shrink-0">
      {banner ? (
        <div className={cn('flex items-center gap-2 border-b px-3 py-1.5 text-sm', TONES[banner.tone])}>
          {banner.icon === 'spinner' ? (
            <Spinner className="size-4 shrink-0" />
          ) : (
            <Icon name={banner.icon} className="size-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1">{banner.text}</span>
          {banner.login ? (
            <Link href="/prijava" className="shrink-0 font-semibold underline underline-offset-2">
              Prijava
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
