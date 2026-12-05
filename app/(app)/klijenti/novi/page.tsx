import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ClientForm } from '@/components/clients/ClientForm'
import { ClientFormSkeleton } from '@/components/clients/ClientFormSkeleton'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { getServiceTypes } from '@/lib/clients/queries'
import { emptyClientFormValues } from '@/lib/clients/schema'
import { todayInBelgrade } from '@/lib/dates'

export const metadata: Metadata = {
  title: 'Novi klijent',
}

export default function NewClientPage() {
  return (
    <PageContainer>
      <PageHeader title="Novi klijent" back={{ href: '/klijenti', label: 'Klijenti' }} />
      <Suspense fallback={<ClientFormSkeleton />}>
        <NewClientForm />
      </Suspense>
    </PageContainer>
  )
}

async function NewClientForm() {
  const serviceTypes = await getServiceTypes()

  return (
    <ClientForm
      mode="create"
      initialValues={emptyClientFormValues()}
      serviceTypes={serviceTypes}
      defaultAnchorDate={todayInBelgrade()}
      cancelHref="/klijenti"
    />
  )
}
