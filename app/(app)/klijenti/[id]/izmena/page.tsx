import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { ClientForm } from '@/components/clients/ClientForm'
import { ClientFormSkeleton } from '@/components/clients/ClientFormSkeleton'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { clientDisplayName } from '@/lib/clients/format'
import { getClient, getServiceTypes } from '@/lib/clients/queries'
import { clientToFormValues } from '@/lib/clients/schema'
import { todayInBelgrade } from '@/lib/dates'

export const metadata: Metadata = {
  title: 'Izmena klijenta',
}

export default function EditClientPage({ params }: PageProps<'/klijenti/[id]/izmena'>) {
  return (
    <PageContainer>
      <Suspense fallback={<EditClientSkeleton />}>
        <EditClient params={params} />
      </Suspense>
    </PageContainer>
  )
}

async function EditClient({ params }: { params: PageProps<'/klijenti/[id]/izmena'>['params'] }) {
  const { id } = await params
  const [client, serviceTypes] = await Promise.all([getClient(id), getServiceTypes()])
  if (!client) notFound()

  return (
    <>
      <PageHeader
        title="Izmena klijenta"
        description={clientDisplayName(client)}
        back={{ href: `/klijenti/${client.id}`, label: 'Nazad na klijenta' }}
      />
      <ClientForm
        mode="edit"
        initialValues={clientToFormValues(client)}
        serviceTypes={serviceTypes}
        defaultAnchorDate={todayInBelgrade()}
        cancelHref={`/klijenti/${client.id}`}
      />
    </>
  )
}

function EditClientSkeleton() {
  return (
    <>
      <PageHeader title="Izmena klijenta" />
      <ClientFormSkeleton />
    </>
  )
}
