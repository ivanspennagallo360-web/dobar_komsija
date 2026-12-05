'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'

import { logout } from '@/app/actions/auth'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Icon, Spinner } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { pluralSr } from '@/lib/labels'
import { clearOfflineData } from '@/lib/offline/clear'
import { getOutbox, getServerOutbox, pendingCount, subscribeToOutbox } from '@/lib/offline/outbox'

/**
 * Odjava: ako ima neposlatih izmena, prvo potvrda. Zatim se brišu podaci sa uređaja
 * (red izmena, snimak dana, keširane stranice), Server Action briše sesiju, a puno
 * ponovno učitavanje briše sve stranice koje Next čuva u memoriji (Activity), pa
 * dugme Nazad posle odjave ne prikazuje podatke.
 */
export function LogoutButton({ className }: { className?: string }) {
  const [pending, startTransition] = useTransition()
  const [confirming, setConfirming] = useState(false)
  const outbox = useSyncExternalStore(subscribeToOutbox, getOutbox, getServerOutbox)
  const unsent = pendingCount(outbox)

  const doLogout = () =>
    startTransition(async () => {
      await clearOfflineData()
      await logout()
      window.location.replace('/prijava')
    })

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => (unsent > 0 ? setConfirming(true) : doLogout())}
        className={cn(
          'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60',
          className,
        )}
      >
        {pending ? <Spinner /> : <Icon name="logout" className="size-4" />}
        Odjava
      </button>
      <ConfirmDialog
        open={confirming}
        title="Odjava sa neposlatim izmenama?"
        description={`${unsent} ${pluralSr(unsent, ['izmena još nije poslata', 'izmene još nisu poslate', 'izmena još nije poslato'])} (nema interneta). Ako se sada odjaviš, te izmene se gube. Bolje sačekaj internet pa se odjavi.`}
        confirmLabel="Odjavi se i obriši izmene"
        cancelLabel="Ostani prijavljen"
        pending={pending}
        onConfirm={doLogout}
        onCancel={() => setConfirming(false)}
      />
    </>
  )
}
