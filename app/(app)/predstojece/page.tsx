import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { UpcomingServices } from '@/components/services/UpcomingServices'
import { Skeleton } from '@/components/ui/Skeleton'
import { getActiveServiceTypes, getSchedulingClients } from '@/lib/clients/queries'
import { todayInBelgrade } from '@/lib/dates'
import { getUpcomingServices } from '@/lib/pickups/queries'

export const metadata: Metadata = {
  title: 'Predstojeće usluge',
}

/** Jednokratne usluge od danas nadalje: zakazivanje, pomeranje i otkazivanje. */
export default function UpcomingPage() {
  return (
    <PageContainer>
      <PageHeader title="Predstojeće usluge" description="Jednokratne usluge, npr. krupni otpad ili šut" />
      <Suspense fallback={<UpcomingSkeleton />}>
        <UpcomingContent />
      </Suspense>
    </PageContainer>
  )
}

async function UpcomingContent() {
  const [items, serviceTypes, clients] = await Promise.all([
    getUpcomingServices(),
    getActiveServiceTypes(),
    getSchedulingClients(),
  ])
  return <UpcomingServices items={items} serviceTypes={serviceTypes} clients={clients} today={todayInBelgrade()} />
}

function UpcomingSkeleton() {
  return (
    <div role="status" aria-label="Učitavam usluge" className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-11 w-36 rounded-lg" />
      </div>
      <Skeleton className="h-5 w-28" />
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-24 w-full rounded-xl" />
      ))}
    </div>
  )
}
