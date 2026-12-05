import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { ClientHistoryList, ClientHistoryTotals } from '@/components/history/ClientHistoryList'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { clientDisplayName } from '@/lib/clients/format'
import { getClient } from '@/lib/clients/queries'
import { capitalizeSr, formatMonthSr } from '@/lib/dates'
import { pluralSr } from '@/lib/labels'
import { getClientHistory } from '@/lib/pickups/queries'
import type { HistoryPickup } from '@/lib/pickups/types'

export const metadata: Metadata = {
  title: 'Istorija klijenta',
}

export default function ClientHistoryPage({ params }: PageProps<'/klijenti/[id]/istorija'>) {
  return (
    <PageContainer>
      <Suspense fallback={<HistorySkeleton />}>
        <ClientHistoryContent params={params} />
      </Suspense>
    </PageContainer>
  )
}

function groupByMonth(pickups: HistoryPickup[]) {
  const groups = new Map<string, HistoryPickup[]>()
  for (const pickup of pickups) {
    const month = pickup.scheduled_date.slice(0, 7)
    const list = groups.get(month)
    if (list) list.push(pickup)
    else groups.set(month, [pickup])
  }
  return [...groups.entries()]
}

async function ClientHistoryContent({ params }: { params: PageProps<'/klijenti/[id]/istorija'>['params'] }) {
  const { id } = await params
  const [client, history] = await Promise.all([getClient(id), getClientHistory(id, null)])
  if (!client || !history) notFound()

  const months = groupByMonth(history.pickups)

  return (
    <>
      <PageHeader
        back={{ href: `/klijenti/${client.id}`, label: clientDisplayName(client) }}
        title="Istorija odvoza"
        description={`${clientDisplayName(client)} · ${client.address}`}
      />
      <div className="flex flex-col gap-4">
        <ClientHistoryTotals totals={history.totals} />
        {months.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
            Još nema završenih odvoza za ovog klijenta.
          </p>
        ) : (
          months.map(([month, pickups]) => {
            const pickedUp = pickups.filter((pickup) => pickup.status === 'picked_up').length
            return (
              <section
                key={month}
                aria-labelledby={`mesec-${month}`}
                className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5"
              >
                <h2 id={`mesec-${month}`} className="mb-3 flex items-baseline justify-between gap-3">
                  <span className="text-base font-semibold">{capitalizeSr(formatMonthSr(month))}</span>
                  <span className="text-sm text-muted">
                    {pickedUp} {pluralSr(pickedUp, ['odvoz', 'odvoza', 'odvoza'])}
                  </span>
                </h2>
                <ClientHistoryList pickups={pickups} />
              </section>
            )
          })
        )}
      </div>
    </>
  )
}

function HistorySkeleton() {
  return (
    <div role="status" aria-label="Učitavam istoriju" className="flex flex-col gap-4">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  )
}
