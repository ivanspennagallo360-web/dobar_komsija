import type { Metadata } from 'next'

import { buttonClasses } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'

export const metadata: Metadata = {
  title: 'Nema interneta',
}

/**
 * Statična stranica koju service worker prikazuje kad nema interneta, a tražena
 * stranica nije sačuvana na telefonu. Obični linkovi (ne <Link>): pun zahtev ide kroz
 * service worker, koji za mapu i Danas ima sačuvanu verziju.
 */
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
        <Icon name="wifiOff" className="size-7" />
      </span>
      <h1 className="text-xl font-semibold">Nema interneta</h1>
      <p className="max-w-sm text-sm text-muted">
        Ova stranica traži internet. Mapa i Danas rade i bez interneta: označavanje se čuva na telefonu i šalje se
        čim se veza vrati.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- pun zahtev kroz service worker */}
        <a href="/" className={buttonClasses({ variant: 'primary' })}>
          <Icon name="map" className="size-4" />
          Mapa
        </a>
        <a href="/danas" className={buttonClasses({ variant: 'secondary' })}>
          <Icon name="today" className="size-4" />
          Danas
        </a>
      </div>
    </main>
  )
}
