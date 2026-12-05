import type { Metadata } from 'next'
import { connection } from 'next/server'
import { Suspense } from 'react'

import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { OfflineRouteFallback } from '@/components/offline/OfflineRouteFallback'
import { DanasScreen } from '@/components/route/DanasScreen'
import { Skeleton } from '@/components/ui/Skeleton'
import { formatDateSr, todayInBelgrade, weekdayNameSr } from '@/lib/dates'
import { getTodayRoute } from '@/lib/pickups/queries'

export const metadata: Metadata = {
  title: 'Danas',
}

/** Danas: urađeno / preostalo, ručni redosled i promena statusa. */
export default function TodayPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Danas"
        description={
          <Suspense fallback={<Skeleton className="h-4 w-44" />}>
            <TodayDate />
          </Suspense>
        }
      />
      <Suspense
        fallback={
          <OfflineRouteFallback screen="danas">
            <TodaySkeleton />
          </OfflineRouteFallback>
        }
      >
        <TodayContent />
      </Suspense>
    </PageContainer>
  )
}

/** Datum zavisi od trenutka zahteva, pa nije deo statičnog shell-a. */
async function TodayDate() {
  await connection()
  const today = todayInBelgrade()
  const weekday = weekdayNameSr(today)
  return (
    <span>
      {weekday.charAt(0).toUpperCase() + weekday.slice(1)}, {formatDateSr(today)}
    </span>
  )
}

async function TodayContent() {
  const route = await getTodayRoute()
  return <DanasScreen route={route} />
}

function TodaySkeleton() {
  return (
    <div role="status" aria-label="Učitavam današnje odvoze" className="flex flex-col gap-6">
      <Skeleton className="h-44 w-full rounded-2xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-32" />
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}
