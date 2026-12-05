import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'

import { AbsenceCard } from '@/components/clients/AbsenceCard'
import { ArchiveButton } from '@/components/clients/ArchiveButton'
import { LocationBadge } from '@/components/clients/ClientCard'
import { ClientHistoryList, ClientHistoryTotals } from '@/components/history/ClientHistoryList'
import { PageContainer, PageHeader } from '@/components/layout/PageHeader'
import { MiniMap } from '@/components/map/MiniMap'
import { UpcomingOneOffs } from '@/components/pickups/UpcomingOneOffs'
import { buttonClasses } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Icon, type IconName } from '@/components/ui/icons'
import {
  clientDisplayName,
  clientSecondaryName,
  formatPhone,
  formatUnit,
} from '@/lib/clients/format'
import { getActiveServiceTypes, getClient, getClientAbsences } from '@/lib/clients/queries'
import { todayInBelgrade } from '@/lib/dates'
import { BUILDING_TYPE_LABELS, CLIENT_TYPE_LABELS, LOCATION_ACCURACY_LABELS } from '@/lib/labels'
import { getClientHistory, getClientUpcomingOneOffs } from '@/lib/pickups/queries'
import { describeSchedule } from '@/lib/schedule/describe'

export const metadata: Metadata = {
  title: 'Klijent',
}

export default function ClientPage({ params }: PageProps<'/klijenti/[id]'>) {
  return (
    <PageContainer>
      <Suspense fallback={<ClientDetailSkeleton />}>
        <ClientDetail params={params} />
      </Suspense>
    </PageContainer>
  )
}

function DetailCard({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted uppercase">
        <Icon name={icon} className="size-4" />
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:flex-row sm:gap-4">
      <dt className="text-sm text-muted sm:w-40 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

async function ClientDetail({ params }: { params: PageProps<'/klijenti/[id]'>['params'] }) {
  const { id } = await params
  const client = await getClient(id)
  if (!client) notFound()

  const name = clientDisplayName(client)
  const secondary = clientSecondaryName(client)
  const unit = formatUnit(client)
  const archived = client.archived_at !== null

  return (
    <>
      <PageHeader
        back={{ href: '/klijenti', label: 'Klijenti' }}
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {secondary ? <span>Kontakt: {secondary}</span> : null}
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-foreground">
              {CLIENT_TYPE_LABELS[client.client_type]}
            </span>
            {archived ? (
              <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100">
                Arhiviran
              </span>
            ) : null}
            <LocationBadge client={client} />
          </span>
        }
        actions={
          <>
            <Link href={`/klijenti/${client.id}/izmena`} className={buttonClasses({ variant: 'secondary' })}>
              <Icon name="pencil" className="size-4" />
              Izmeni
            </Link>
            <ArchiveButton clientId={client.id} clientName={name} archived={archived} />
          </>
        }
      />

      {archived ? (
        <p className="mb-4 rounded-xl bg-surface-muted px-4 py-3 text-sm">
          Klijent je arhiviran: ne vidi se na mapi ni u listi aktivnih klijenata. Podaci i istorija su
          sačuvani.
        </p>
      ) : null}

      <div className="flex flex-col gap-4">
        {client.phone ? (
          <a
            href={`tel:${client.phone}`}
            className={buttonClasses({ variant: 'primary', className: 'h-12 w-full text-base sm:w-fit' })}
          >
            <Icon name="phone" className="size-5" />
            Pozovi {formatPhone(client.phone)}
          </a>
        ) : null}

        <DetailCard title="Adresa i pristup" icon="home">
          <dl className="divide-y divide-border">
            <InfoRow label="Adresa">
              {client.address}, {client.settlement}
            </InfoRow>
            <InfoRow label="Objekat">
              {BUILDING_TYPE_LABELS[client.building_type]}
              {unit ? <span className="text-muted"> · {unit}</span> : null}
            </InfoRow>
            <InfoRow label="Interfon / šifra">{client.entry_code ?? <span className="text-muted">—</span>}</InfoRow>
            <InfoRow label="Telefon">
              {client.phone ? (
                <a href={`tel:${client.phone}`} className="font-medium text-brand-700 underline-offset-2 hover:underline dark:text-brand-300">
                  {formatPhone(client.phone)}
                </a>
              ) : (
                <span className="text-muted">—</span>
              )}
            </InfoRow>
          </dl>
        </DetailCard>

        <DetailCard title="Raspored odvoza" icon="calendar">
          <p>{describeSchedule(client.schedule)}</p>
          {client.schedule && !client.schedule.service_type.is_active ? (
            <p className="mt-1 text-sm text-muted">Tip usluge je sakriven u Podešavanjima, ali raspored važi.</p>
          ) : null}
        </DetailCard>

        <Suspense fallback={<Skeleton className="h-32 w-full rounded-2xl" />}>
          <ClientOneOffs clientId={client.id} clientName={name} archived={archived} />
        </Suspense>

        <Suspense fallback={<Skeleton className="h-28 w-full rounded-2xl" />}>
          <ClientAbsences clientId={client.id} clientName={name} archived={archived} />
        </Suspense>

        {client.notes ? (
          <DetailCard title="Napomena" icon="note">
            <p className="whitespace-pre-line">{client.notes}</p>
          </DetailCard>
        ) : null}

        <DetailCard title="Lokacija" icon="pin">
          {client.latitude !== null && client.longitude !== null && client.location_accuracy ? (
            <div className="flex flex-col gap-2">
              <div className="isolate h-56 overflow-hidden rounded-xl border border-border sm:h-64">
                <MiniMap
                  latitude={client.latitude}
                  longitude={client.longitude}
                  accuracy={client.location_accuracy}
                />
              </div>
              <p className="text-sm text-muted">{LOCATION_ACCURACY_LABELS[client.location_accuracy]}</p>
            </div>
          ) : (
            <p className="text-sm text-muted">
              Klijent nema lokaciju i ne vidi se na mapi.{' '}
              <Link href={`/klijenti/${client.id}/izmena`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
                Postavi pin
              </Link>
            </p>
          )}
        </DetailCard>

        <Suspense fallback={<Skeleton className="h-56 w-full rounded-2xl" />}>
          <ClientHistorySection clientId={client.id} />
        </Suspense>
      </div>
    </>
  )
}

/** Jednokratni odvozi u sopstvenom <Suspense>, da ne zadržavaju ostatak stranice. */
async function ClientOneOffs({ clientId, clientName, archived }: { clientId: string; clientName: string; archived: boolean }) {
  const [items, serviceTypes] = await Promise.all([getClientUpcomingOneOffs(clientId), getActiveServiceTypes()])
  return (
    <UpcomingOneOffs
      clientId={clientId}
      clientName={clientName}
      archived={archived}
      items={items}
      serviceTypes={serviceTypes}
      today={todayInBelgrade()}
    />
  )
}

async function ClientAbsences({ clientId, clientName, archived }: { clientId: string; clientName: string; archived: boolean }) {
  const absences = await getClientAbsences(clientId)
  return (
    <AbsenceCard
      clientId={clientId}
      clientName={clientName}
      archived={archived}
      absences={absences}
      today={todayInBelgrade()}
    />
  )
}

/** Poslednjih 10 odvoza i ukupni brojevi; ceo spisak je na posebnoj stranici. */
async function ClientHistorySection({ clientId }: { clientId: string }) {
  const history = await getClientHistory(clientId, 10)
  if (!history) return null
  return (
    <DetailCard title="Istorija odvoza" icon="history">
      <div className="flex flex-col gap-4">
        <ClientHistoryTotals totals={history.totals} />
        {history.pickups.length > 0 ? (
          <>
            <ClientHistoryList pickups={history.pickups} />
            <Link
              href={`/klijenti/${clientId}/istorija`}
              className={buttonClasses({ variant: 'secondary', className: 'w-full sm:w-fit' })}
            >
              Cela istorija
              <Icon name="chevronRight" className="size-4" />
            </Link>
          </>
        ) : (
          <p className="text-sm text-muted">Još nema završenih odvoza.</p>
        )}
      </div>
    </DetailCard>
  )
}

function ClientDetailSkeleton() {
  return (
    <div role="status" aria-label="Učitavam klijenta" className="flex flex-col gap-4">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-12 w-full sm:w-56" />
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  )
}
