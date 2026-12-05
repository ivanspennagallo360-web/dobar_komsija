import type { Metadata } from 'next'
import { Suspense } from 'react'

import { DayPanel, DayPanelPrompt } from '@/components/calendar/DayPanel'
import { MonthCalendar } from '@/components/calendar/MonthCalendar'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { getCalendarDay, getCalendarMonth } from '@/lib/calendar/queries'
import { getActiveServiceTypes, getSchedulingClients } from '@/lib/clients/queries'
import { isIsoDate, isIsoMonth, todayInBelgrade } from '@/lib/dates'

export const metadata: Metadata = {
  title: 'Kalendar',
}

type SearchParams = PageProps<'/kalendar'>['searchParams']

/** Izabrani mesec i dan iz URL-a (?mesec=YYYY-MM&dan=YYYY-MM-DD); podrazumevano danas. */
async function resolveView(searchParams: SearchParams) {
  const params = await searchParams
  const today = todayInBelgrade()
  const rawMonth = typeof params.mesec === 'string' ? params.mesec : null
  const rawDay = typeof params.dan === 'string' ? params.dan : null
  const day = isIsoDate(rawDay) ? rawDay : null
  const month = isIsoMonth(rawMonth) ? rawMonth : (day ?? today).slice(0, 7)
  // Bez izabranog dana: danas, ako je u prikazanom mesecu.
  const selected = day ?? (today.startsWith(month) ? today : null)
  return { today, month, selected }
}

/**
 * Kalendar: mesec sa brojem klijenata po danu i spisak izabranog dana.
 * searchParams se čita unutar <Suspense> (statični shell ostaje za prefetch), a mesec i
 * dan imaju odvojene granice.
 */
export default function CalendarPage({ searchParams }: PageProps<'/kalendar'>) {
  return (
    <PageContainer wide>
      <PageHeader title="Kalendar" description="Broj klijenata po danu. Dodir na dan otvara spisak." />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Suspense fallback={<MonthSkeleton />}>
          <CalendarMonth searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<DaySkeleton />}>
          <CalendarDayPanel searchParams={searchParams} />
        </Suspense>
      </div>
    </PageContainer>
  )
}

async function CalendarMonth({ searchParams }: { searchParams: SearchParams }) {
  const { today, month, selected } = await resolveView(searchParams)
  const days = await getCalendarMonth(`${month}-01`)
  return <MonthCalendar month={month} today={today} selected={selected} days={days} />
}

async function CalendarDayPanel({ searchParams }: { searchParams: SearchParams }) {
  const { today, selected } = await resolveView(searchParams)
  if (!selected) return <DayPanelPrompt />
  const canSchedule = selected >= today
  const [data, serviceTypes, clients] = await Promise.all([
    getCalendarDay(selected),
    canSchedule ? getActiveServiceTypes() : Promise.resolve([]),
    canSchedule ? getSchedulingClients() : Promise.resolve([]),
  ])
  return <DayPanel data={data} today={today} serviceTypes={serviceTypes} clients={clients} />
}

function MonthSkeleton() {
  return (
    <div role="status" aria-label="Učitavam kalendar" className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <Skeleton className="mx-auto mb-4 h-6 w-40" />
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 42 }, (_, index) => (
          <Skeleton key={index} className="h-12 rounded-lg sm:h-16" />
        ))}
      </div>
    </div>
  )
}

function DaySkeleton() {
  return (
    <div role="status" aria-label="Učitavam dan" className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-32" />
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  )
}
