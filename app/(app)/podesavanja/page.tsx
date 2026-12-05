import type { Metadata } from 'next'
import { Suspense, type ReactNode } from 'react'

import { LogoutButton } from '@/components/layout/LogoutButton'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { InstallButton } from '@/components/settings/InstallButton'
import { NavAppToggle } from '@/components/settings/NavAppToggle'
import { PushToggle } from '@/components/settings/PushToggle'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { Skeleton } from '@/components/ui/Skeleton'
import { getServiceTypes } from '@/lib/clients/queries'
import { getCurrentUser } from '@/lib/dal'
import { ServiceTypesManager } from './ServiceTypesManager'

export const metadata: Metadata = {
  title: 'Podešavanja',
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export default function SettingsPage() {
  return (
    <PageContainer>
      <PageHeader title="Podešavanja" />
      <div className="flex flex-col gap-4">
        <SettingsSection title="Izgled" description="Izbor se pamti na ovom uređaju.">
          <div className="max-w-md">
            <ThemeToggle />
          </div>
        </SettingsSection>

        <SettingsSection
          title="Navigacija"
          description="Aplikacija koja se otvara na dugme „Navigacija“. Izbor se pamti na ovom uređaju."
        >
          <div className="max-w-md">
            <NavAppToggle />
          </div>
        </SettingsSection>

        <SettingsSection
          title="Obaveštenja"
          description="Podsetnik za sutrašnje jednokratne usluge stiže dan ranije, posle 18 h. Uključuje se posebno na svakom uređaju."
        >
          <PushToggle />
        </SettingsSection>

        <SettingsSection
          title="Instalacija"
          description="Instalirana aplikacija ima ikonicu na početnom ekranu, otvara se preko celog ekrana i radi bez interneta za današnje odvoze."
        >
          <InstallButton />
        </SettingsSection>

        <SettingsSection title="Nalog">
          <Suspense fallback={<Skeleton className="h-11 w-full max-w-md" />}>
            <AccountInfo />
          </Suspense>
        </SettingsSection>

        <SettingsSection
          title="Tipovi usluga"
          description="Nude se u rasporedu klijenta. Tip se ne briše nego sakriva: skriven tip se ne nudi u novoj formi, ali ostaje kod klijenata koji ga već imaju."
        >
          <Suspense fallback={<ServiceTypesSkeleton />}>
            <ServiceTypesSection />
          </Suspense>
        </SettingsSection>
      </div>
    </PageContainer>
  )
}

async function AccountInfo() {
  const user = await getCurrentUser()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-muted">Prijavljen kao</p>
        <p className="truncate font-medium">{user?.email ?? '—'}</p>
      </div>
      <LogoutButton className="border border-border" />
    </div>
  )
}

async function ServiceTypesSection() {
  const serviceTypes = await getServiceTypes()
  return <ServiceTypesManager serviceTypes={serviceTypes} />
}

function ServiceTypesSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-11 w-full" />
      ))}
      <Skeleton className="mt-2 h-11 w-full" />
    </div>
  )
}
