import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ClientTotals } from '@/components/history/ClientTotals'
import { MonthlyReportView } from '@/components/history/MonthlyReportView'
import { StatsView } from '@/components/history/StatsView'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/cn'
import { addMonthsIso, isIsoMonth, todayInBelgrade } from '@/lib/dates'
import { getClientTotals, getMonthlyReport, getStats } from '@/lib/history/queries'
import type { StatPeriod } from '@/lib/labels'

export const metadata: Metadata = {
  title: 'Istorija',
}

type SearchParams = PageProps<'/istorija'>['searchParams']
type View = 'statistika' | 'klijenti' | 'izvestaj'

const VIEWS: { value: View; label: string }[] = [
  { value: 'statistika', label: 'Statistika' },
  { value: 'klijenti', label: 'Po klijentu' },
  { value: 'izvestaj', label: 'Mesečni izveštaj' },
]

const PERIODS: readonly StatPeriod[] = ['dan', 'nedelja', 'mesec']

function single(value: string | string[] | undefined): string | null {
  return typeof value === 'string' ? value : null
}

/** Pogled iz URL-a: ?pogled=statistika|klijenti|izvestaj, uz ?period= ili ?mesec=. */
async function resolveView(searchParams: SearchParams) {
  const params = await searchParams
  const rawView = single(params.pogled)
  const view: View = VIEWS.some((item) => item.value === rawView) ? (rawView as View) : 'statistika'
  const rawPeriod = single(params.period)
  const period: StatPeriod = PERIODS.includes(rawPeriod as StatPeriod) ? (rawPeriod as StatPeriod) : 'nedelja'
  const today = todayInBelgrade()
  const currentMonth = today.slice(0, 7)
  const rawMonth = single(params.mesec)
  // Podrazumevano prošli mesec (završen); budući meseci se ne prikazuju.
  const month =
    isIsoMonth(rawMonth) && rawMonth <= currentMonth ? rawMonth : addMonthsIso(today, -1).slice(0, 7)
  return { view, period, month, currentMonth }
}

/**
 * Istorija: statistika kroz vreme, zbir po klijentu i mesečni izveštaj.
 * searchParams se čita unutar <Suspense>, pa naslov i okvir ostaju statični.
 */
export default function HistoryPage({ searchParams }: PageProps<'/istorija'>) {
  return (
    <PageContainer wide>
      <PageHeader title="Istorija" description="Koliko je odvezeno: po danu, nedelji i mesecu, i po klijentu." />
      <Suspense fallback={<HistorySkeleton />}>
        <HistoryContent searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  )
}

async function HistoryContent({ searchParams }: { searchParams: SearchParams }) {
  const { view, period, month, currentMonth } = await resolveView(searchParams)
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Prikaz istorije" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-1 border-b border-border">
          {VIEWS.map((item) => (
            <li key={item.value}>
              <Link
                href={`/istorija?pogled=${item.value}`}
                scroll={false}
                aria-current={item.value === view ? 'page' : undefined}
                className={cn(
                  '-mb-px flex min-h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-brand-500',
                  item.value === view
                    ? 'border-brand-600 text-foreground dark:border-brand-400'
                    : 'border-transparent text-muted hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {view === 'statistika' ? (
        <StatsView stats={await getStats(period)} />
      ) : view === 'klijenti' ? (
        <ClientTotals totals={await getClientTotals()} />
      ) : (
        <MonthlyReportView report={await getMonthlyReport(month)} currentMonth={currentMonth} />
      )}
    </div>
  )
}

function HistorySkeleton() {
  return (
    <div role="status" aria-label="Učitavam istoriju" className="flex flex-col gap-5">
      <Skeleton className="h-11 w-80 max-w-full" />
      <Skeleton className="h-11 w-64 max-w-full rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  )
}
