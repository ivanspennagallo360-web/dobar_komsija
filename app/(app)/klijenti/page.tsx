import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ClientsBrowser } from '@/components/clients/ClientsBrowser'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { buttonClasses } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Icon } from '@/components/ui/icons'
import { getClients } from '@/lib/clients/queries'

export const metadata: Metadata = {
  title: 'Klijenti',
}

export default function ClientsPage({ searchParams }: PageProps<'/klijenti'>) {
  return (
    <PageContainer>
      <PageHeader
        title="Klijenti"
        actions={
          <Link href="/klijenti/novi" className={buttonClasses({ variant: 'primary' })}>
            <Icon name="plus" className="size-4" />
            Novi klijent
          </Link>
        }
      />
      <Suspense fallback={<ClientsListSkeleton />}>
        <ClientsList searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  )
}

async function ClientsList({ searchParams }: { searchParams: PageProps<'/klijenti'>['searchParams'] }) {
  const [clients, params] = await Promise.all([getClients(), searchParams])
  const initialFilter = params.filter === 'bez-lokacije' ? 'bez-lokacije' : undefined

  // key: drugačiji početni filter iz URL-a znači novo početno stanje liste.
  return <ClientsBrowser key={initialFilter ?? 'svi'} clients={clients} initialFilter={initialFilter} />
}

function ClientsListSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Učitavam klijente">
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-11 w-full" />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Skeleton className="h-11 sm:w-44" />
        <Skeleton className="h-11 sm:w-48" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}
