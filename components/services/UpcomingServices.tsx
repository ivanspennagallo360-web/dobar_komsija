'use client'

import Link from 'next/link'
import { useOffline } from 'next/offline'
import { useEffect, useMemo, useState, useTransition } from 'react'

import { cancelOneOffAction } from '@/app/actions/services'
import { Button, buttonClasses } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Icon } from '@/components/ui/icons'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'
import { clientDisplayName, formatAddress } from '@/lib/clients/format'
import type { SchedulingClient, ServiceType } from '@/lib/clients/types'
import { capitalizeSr, formatDateSr, relativeDaySr } from '@/lib/dates'
import { pluralSr } from '@/lib/labels'
import type { UpcomingService } from '@/lib/pickups/types'
import { RescheduleDialog, type RescheduleTarget } from './RescheduleDialog'
import { ScheduleServiceDialog } from './ScheduleServiceDialog'

type UpcomingServicesProps = {
  items: UpcomingService[]
  serviceTypes: ServiceType[]
  clients: SchedulingClient[]
  today: string
}

/** Predstojeće jednokratne usluge, grupisane po danu (sidro #YYYY-MM-DD za klik na obaveštenje). */
export function UpcomingServices({ items, serviceTypes, clients, today }: UpcomingServicesProps) {
  const [typeFilter, setTypeFilter] = useState<ReadonlySet<string>>(() => new Set())
  const [rescheduling, setRescheduling] = useState<RescheduleTarget | null>(null)
  const [cancelling, setCancelling] = useState<UpcomingService | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [cancelPending, startCancel] = useTransition()
  const offline = useOffline()

  // Tipovi koji se pojavljuju u listi (i sakriveni tipovi koji još imaju usluge).
  const types = useMemo(() => {
    const seen = new Map<string, string>()
    for (const item of items) seen.set(item.service_type.id, item.service_type.name)
    return [...seen].map(([id, name]) => ({ id, name }))
  }, [items])

  const groups = useMemo(() => {
    const visible = typeFilter.size === 0 ? items : items.filter((item) => typeFilter.has(item.service_type.id))
    const byDay = new Map<string, UpcomingService[]>()
    for (const item of visible) {
      const list = byDay.get(item.scheduled_date)
      if (list) list.push(item)
      else byDay.set(item.scheduled_date, [item])
    }
    return [...byDay]
  }, [items, typeFilter])

  // Klik na obaveštenje otvara /predstojece#YYYY-MM-DD: lista stiže posle prvog prikaza.
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1))
    if (!hash) return
    document.getElementById(hash)?.scrollIntoView({ block: 'start' })
  }, [])

  const toggleType = (id: string, checked: boolean) =>
    setTypeFilter((previous) => {
      const next = new Set(previous)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {items.length === 0
            ? 'Nema zakazanih usluga.'
            : `${items.length} ${pluralSr(items.length, ['usluga', 'usluge', 'usluga'])} od danas nadalje`}
        </p>
        <ScheduleServiceDialog serviceTypes={serviceTypes} clients={clients} today={today} variant="primary" size="md" />
      </div>

      {types.length > 1 ? (
        <div role="group" aria-label="Filter po tipu usluge" className="flex flex-wrap gap-2">
          {types.map((type) => (
            <Chip key={type.id} checked={typeFilter.has(type.id)} onChange={(checked) => toggleType(type.id, checked)}>
              {type.name}
            </Chip>
          ))}
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <Icon name="upcoming" className="size-8 text-muted" />
          <p className="font-medium">Nema zakazanih usluga.</p>
          <p className="max-w-sm text-sm text-muted">
            Jednokratne usluge (npr. krupni otpad ili šut) zakazuju se unapred. Dan pre usluge u 18 h stiže
            obaveštenje, ako je uključeno u Podešavanjima.
          </p>
        </div>
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted">Nema usluga izabranog tipa.</p>
      ) : (
        groups.map(([day, list]) => (
          <section key={day} id={day} aria-labelledby={`dan-${day}`} className="flex scroll-mt-4 flex-col gap-2">
            <h2 id={`dan-${day}`} className="flex items-baseline gap-2 text-sm font-semibold">
              <span>{capitalizeSr(relativeDaySr(day, today))}</span>
              <span className="font-normal text-muted">{formatDateSr(day)}</span>
              <span className="ml-auto rounded-full bg-surface-muted px-2 py-0.5 text-xs tabular-nums">{list.length}</span>
            </h2>
            <ul className="flex flex-col gap-2">
              {list.map((item) => (
                <ServiceRow
                  key={item.id}
                  item={item}
                  disabled={offline}
                  onReschedule={() =>
                    setRescheduling({
                      id: item.id,
                      clientId: item.client.id,
                      date: item.scheduled_date,
                      title: `${item.service_type.name} · ${clientDisplayName(item.client)}`,
                    })
                  }
                  onCancel={() => {
                    setCancelError(null)
                    setCancelling(item)
                  }}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      <RescheduleDialog target={rescheduling} today={today} onClose={() => setRescheduling(null)} />

      <ConfirmDialog
        open={cancelling !== null}
        title="Otkazati uslugu?"
        description={
          cancelling ? (
            <p>
              {cancelling.service_type.name} za {clientDisplayName(cancelling.client)}, {formatDateSr(cancelling.scheduled_date)}.
              Usluga ostaje u istoriji kao otkazan termin.
            </p>
          ) : null
        }
        confirmLabel="Otkaži uslugu"
        cancelLabel="Nazad"
        pending={cancelPending}
        error={cancelError}
        onCancel={() => setCancelling(null)}
        onConfirm={() =>
          startCancel(async () => {
            if (!cancelling) return
            const result = await callAction(() => cancelOneOffAction(cancelling.id, cancelling.client.id), {
              ok: false,
              message: OFFLINE_MESSAGE,
            })
            if (result.ok) setCancelling(null)
            else setCancelError(result.message)
          })
        }
      />
    </div>
  )
}

function ServiceRow({
  item,
  disabled,
  onReschedule,
  onCancel,
}: {
  item: UpcomingService
  disabled: boolean
  onReschedule: () => void
  onCancel: () => void
}) {
  const name = clientDisplayName(item.client)
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-xs sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300">
          <Icon name={item.client.client_type === 'business' ? 'briefcase' : 'home'} className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-muted">{formatAddress(item.client)}</p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium">{item.service_type.name}</span>
            {item.absent ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                Klijent je odsutan tog dana
              </span>
            ) : null}
            {item.reminded_at ? (
              <span className="inline-flex items-center gap-1 text-muted">
                <Icon name="bell" className="size-3.5" />
                Podsetnik poslat
              </span>
            ) : null}
          </p>
          {item.notes ? <p className="mt-1 text-sm whitespace-pre-line">{item.notes}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 sm:shrink-0 sm:justify-end">
        <Link
          href={`/klijenti/${item.client.id}`}
          className={buttonClasses({ variant: 'ghost', size: 'sm' })}
          aria-label={`Detalji klijenta: ${name}`}
        >
          <Icon name="users" className="size-4" />
          Detalji
        </Link>
        <Button size="sm" variant="secondary" onClick={onReschedule} disabled={disabled}>
          <Icon name="calendar" className="size-4" />
          Pomeri datum
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={disabled}>
          Otkaži
        </Button>
      </div>
    </li>
  )
}
