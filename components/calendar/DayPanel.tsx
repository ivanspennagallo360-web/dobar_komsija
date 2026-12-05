'use client'

import Link from 'next/link'
import { useOffline } from 'next/offline'
import { useEffect, useRef, useState, useTransition } from 'react'

import { cancelOccurrenceAction, cancelOneOffAction, restoreOccurrenceAction } from '@/app/actions/services'
import { RescheduleDialog, type RescheduleTarget } from '@/components/services/RescheduleDialog'
import { ScheduleServiceDialog } from '@/components/services/ScheduleServiceDialog'
import { Button, buttonClasses } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Icon } from '@/components/ui/icons'
import type { CalendarDay, CalendarItem } from '@/lib/calendar/types'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'
import { cn } from '@/lib/cn'
import { clientDisplayName, formatAddress } from '@/lib/clients/format'
import type { SchedulingClient, ServiceType } from '@/lib/clients/types'
import { capitalizeSr, formatDateSr, formatTimeSr, relativeDaySr, weekdayNameSr } from '@/lib/dates'
import { PICKUP_STATUS_TONES, SKIP_REASON_LABELS, pickupStatusLabel, pluralSr } from '@/lib/labels'
import type { ActionResult } from '@/lib/pickups/types'

type DayPanelProps = {
  data: CalendarDay
  today: string
  serviceTypes: ServiceType[]
  clients: SchedulingClient[]
}

type Confirm =
  | { kind: 'occurrence'; item: CalendarItem }
  | { kind: 'restore'; item: CalendarItem }
  | { kind: 'one_off'; item: CalendarItem }

const CONFIRM_TEXT: Record<Confirm['kind'], { title: string; label: string; text: string }> = {
  occurrence: {
    title: 'Otkazati termin?',
    label: 'Otkaži termin',
    text: 'Samo ovaj dan: raspored klijenta ostaje isti. Termin može da se vrati do tog dana.',
  },
  restore: {
    title: 'Vratiti termin?',
    label: 'Vrati termin',
    text: 'Termin se opet računa po rasporedu klijenta.',
  },
  one_off: {
    title: 'Otkazati uslugu?',
    label: 'Otkaži uslugu',
    text: 'Usluga ostaje u istoriji kao otkazan termin.',
  },
}

function statusBadge(item: CalendarItem): { label: string; className: string } {
  if (item.status === 'projected') {
    return { label: 'Planirano', className: 'bg-brand-50 text-brand-800 dark:bg-brand-400/15 dark:text-brand-200' }
  }
  if (item.status === 'pending') {
    return { label: 'Na čekanju', className: 'bg-brand-50 text-brand-800 dark:bg-brand-400/15 dark:text-brand-200' }
  }
  return { label: pickupStatusLabel(item.status, item.cancelReason), className: PICKUP_STATUS_TONES[item.status].badge }
}

/** Spisak klijenata izabranog dana, sa radnjama po stavci (na telefonu ispod meseca). */
export function DayPanel({ data, today, serviceTypes, clients }: DayPanelProps) {
  const { day, items, absences } = data
  const isPast = day < today
  const isToday = day === today
  const isFuture = day > today
  const offline = useOffline()
  const panelRef = useRef<HTMLElement>(null)
  const firstDayRef = useRef(day)

  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [rescheduling, setRescheduling] = useState<RescheduleTarget | null>(null)

  // Na telefonu je panel ispod meseca: posle izbora drugog dana dovodi se u vidno polje.
  useEffect(() => {
    if (day === firstDayRef.current) return
    firstDayRef.current = day
    if (window.matchMedia('(max-width: 1023px)').matches) {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [day])

  const active = items.filter((item) => item.status !== 'cancelled')
  const counts = {
    clients: new Set(active.map((item) => item.client.id)).size,
    done: items.filter((item) => item.status === 'picked_up' || item.status === 'no_garbage').length,
    skipped: items.filter((item) => item.status === 'skipped').length,
    cancelled: items.filter((item) => item.status === 'cancelled').length,
  }

  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const result = await callAction(action, { ok: false, message: OFFLINE_MESSAGE })
      if (result.ok) setConfirm(null)
      else setError(result.message)
    })

  const onConfirm = () => {
    if (!confirm) return
    const { item } = confirm
    if (confirm.kind === 'occurrence' && item.scheduleId) {
      run(() => cancelOccurrenceAction(item.scheduleId!, day, item.client.id))
    } else if (confirm.kind === 'restore' && item.pickupId) {
      run(() => restoreOccurrenceAction(item.pickupId!, item.client.id))
    } else if (confirm.kind === 'one_off' && item.pickupId) {
      run(() => cancelOneOffAction(item.pickupId!, item.client.id))
    }
  }

  const summary = [
    `${counts.clients} ${pluralSr(counts.clients, ['klijent', 'klijenta', 'klijenata'])}`,
    counts.done > 0 ? `${counts.done} završeno` : null,
    counts.skipped > 0 ? `${counts.skipped} preskočeno` : null,
    counts.cancelled > 0 ? `${counts.cancelled} otkazano` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const relative = relativeDaySr(day, today)

  return (
    <section
      ref={panelRef}
      aria-labelledby="dan-naslov"
      className="flex scroll-mt-4 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5"
    >
      <header className="flex flex-col gap-1">
        {['Danas', 'Sutra', 'Juče'].includes(relative) ? (
          <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase dark:text-brand-300">{relative}</p>
        ) : null}
        <h2 id="dan-naslov" className="text-lg font-semibold">
          {capitalizeSr(weekdayNameSr(day))}, {formatDateSr(day)}
        </h2>
        <p className="text-sm text-muted">{summary}</p>
      </header>

      <div className="flex flex-wrap gap-2">
        {!isPast ? (
          <ScheduleServiceDialog
            serviceTypes={serviceTypes}
            clients={clients}
            today={today}
            date={day}
            label="Zakaži uslugu za ovaj dan"
          />
        ) : null}
        {isToday ? (
          <Link href="/danas" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            <Icon name="today" className="size-4" />
            Otvori Danas
          </Link>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted">{isPast ? 'Tog dana nije bilo odvoza.' : 'Nema zakazanih odvoza.'}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {items.map((item) => {
            const badge = statusBadge(item)
            const name = clientDisplayName(item.client)
            const canCancelOccurrence = isFuture && item.status === 'projected' && item.scheduleId !== null
            const canRestore =
              isFuture &&
              item.source === 'recurring' &&
              item.status === 'cancelled' &&
              item.cancelReason === 'client' &&
              item.pickupId !== null
            const isOpenOneOff = !isPast && item.source === 'one_off' && item.status === 'pending' && item.pickupId !== null
            const detail =
              item.status === 'skipped' && item.skipReason
                ? [SKIP_REASON_LABELS[item.skipReason], item.skipNote].filter(Boolean).join(': ')
                : null
            return (
              <li key={item.key} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/klijenti/${item.client.id}`}
                      className="block truncate font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
                    >
                      {name}
                    </Link>
                    <p className="truncate text-sm text-muted">{formatAddress(item.client)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium">{item.serviceType.name}</span>
                      <span className="text-muted">{item.source === 'one_off' ? 'Jednokratna' : 'Po rasporedu'}</span>
                      <span className={cn('rounded-full px-2 py-0.5 font-medium', badge.className)}>{badge.label}</span>
                      {item.completedAt && item.status !== 'cancelled' && item.status !== 'pending' ? (
                        <span className="text-muted tabular-nums">{formatTimeSr(item.completedAt)}</span>
                      ) : null}
                      {item.absent && item.status !== 'cancelled' ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                          Odsutan
                        </span>
                      ) : null}
                    </p>
                    {detail ? <p className="mt-1 text-sm text-muted">{detail}</p> : null}
                    {item.notes ? <p className="mt-1 text-sm whitespace-pre-line">{item.notes}</p> : null}
                  </div>
                </div>
                {canCancelOccurrence || canRestore || isOpenOneOff ? (
                  <div className="flex flex-wrap gap-1.5">
                    {canCancelOccurrence ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={offline}
                        onClick={() => {
                          setError(null)
                          setConfirm({ kind: 'occurrence', item })
                        }}
                      >
                        <Icon name="ban" className="size-4" />
                        Otkaži termin
                      </Button>
                    ) : null}
                    {canRestore ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={offline}
                        onClick={() => {
                          setError(null)
                          setConfirm({ kind: 'restore', item })
                        }}
                      >
                        <Icon name="undo" className="size-4" />
                        Vrati termin
                      </Button>
                    ) : null}
                    {isOpenOneOff ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={offline}
                          onClick={() =>
                            setRescheduling({
                              id: item.pickupId!,
                              clientId: item.client.id,
                              date: day,
                              title: `${item.serviceType.name} · ${name}`,
                            })
                          }
                        >
                          <Icon name="calendar" className="size-4" />
                          Pomeri datum
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={offline}
                          onClick={() => {
                            setError(null)
                            setConfirm({ kind: 'one_off', item })
                          }}
                        >
                          Otkaži
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {absences.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl bg-surface-muted/70 p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Icon name="away" className="size-4 text-muted" />
            Odsutni ({absences.length})
          </h3>
          <ul className="flex flex-col gap-1 text-sm">
            {absences.map((absence) => (
              <li key={absence.id} className="flex flex-wrap justify-between gap-x-3">
                <Link href={`/klijenti/${absence.client.id}`} className="font-medium hover:underline">
                  {clientDisplayName(absence.client)}
                </Link>
                <span className="text-muted">do {formatDateSr(absence.endDate)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <RescheduleDialog target={rescheduling} today={today} onClose={() => setRescheduling(null)} />

      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? CONFIRM_TEXT[confirm.kind].title : ''}
        description={
          confirm ? (
            <p>
              {confirm.item.serviceType.name} · {clientDisplayName(confirm.item.client)}, {formatDateSr(day)}.{' '}
              {CONFIRM_TEXT[confirm.kind].text}
            </p>
          ) : null
        }
        confirmLabel={confirm ? CONFIRM_TEXT[confirm.kind].label : ''}
        cancelLabel="Nazad"
        tone={confirm?.kind === 'restore' ? 'primary' : 'danger'}
        pending={pending}
        error={error}
        onCancel={() => setConfirm(null)}
        onConfirm={onConfirm}
      />
    </section>
  )
}

export function DayPanelPrompt() {
  return (
    <section className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border p-6 text-center">
      <Icon name="calendar" className="size-8 text-muted" />
      <p className="font-medium">Izaberi dan</p>
      <p className="text-sm text-muted">Dodir na dan u kalendaru otvara spisak klijenata tog dana.</p>
    </section>
  )
}
