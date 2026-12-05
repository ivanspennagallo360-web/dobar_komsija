'use client'

import { useOffline } from 'next/offline'
import { useState, useTransition } from 'react'

import { cancelOneOffAction } from '@/app/actions/services'
import { RescheduleDialog, type RescheduleTarget } from '@/components/services/RescheduleDialog'
import { ScheduleServiceDialog } from '@/components/services/ScheduleServiceDialog'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Icon } from '@/components/ui/icons'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'
import type { ServiceType } from '@/lib/clients/types'
import { daysBetweenIso, formatDateSr, weekdayNameSr } from '@/lib/dates'
import type { UpcomingOneOff } from '@/lib/pickups/types'

type UpcomingOneOffsProps = {
  clientId: string
  clientName: string
  archived: boolean
  items: UpcomingOneOff[]
  serviceTypes: ServiceType[]
  today: string
}

function relativeDay(date: string, today: string): string | null {
  const days = daysBetweenIso(today, date)
  if (days === 0) return 'Danas'
  if (days === 1) return 'Sutra'
  return null
}

/** Kartica „Zakazani odvozi“: jednokratni odvozi na čekanju, sa otkazivanjem i zakazivanjem. */
export function UpcomingOneOffs({ clientId, clientName, archived, items, serviceTypes, today }: UpcomingOneOffsProps) {
  const [cancelling, setCancelling] = useState<UpcomingOneOff | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [rescheduling, setRescheduling] = useState<RescheduleTarget | null>(null)
  const offline = useOffline()

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted uppercase">
          <Icon name="calendarPlus" className="size-4" />
          Zakazani odvozi
        </h2>
        <ScheduleServiceDialog
          fixedClient={{ id: clientId, name: clientName }}
          serviceTypes={serviceTypes}
          today={today}
          label="Zakaži odvoz"
          disabled={archived}
          disabledReason="Arhiviran klijent ne može da dobije nove odvoze"
        />
      </div>

      <div className="mt-3">
        {items.length === 0 ? (
          <p className="text-sm text-muted">
            {archived
              ? 'Arhiviran klijent nema zakazanih odvoza.'
              : 'Nema zakazanih jednokratnih odvoza. Npr. krupni otpad ili šut, za određeni dan.'}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const relative = relativeDay(item.scheduled_date, today)
              const weekday = weekdayNameSr(item.scheduled_date)
              return (
                <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300">
                    <Icon name="calendar" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                      <span>
                        {weekday.charAt(0).toUpperCase() + weekday.slice(1)}, {formatDateSr(item.scheduled_date)}
                      </span>
                      {relative ? (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800 dark:bg-brand-400/15 dark:text-brand-200">
                          {relative}
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {item.service_type.name}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={offline}
                      onClick={() =>
                        setRescheduling({
                          id: item.id,
                          clientId,
                          date: item.scheduled_date,
                          title: `${item.service_type.name} · ${clientName}`,
                        })
                      }
                      aria-label={`Pomeri datum odvoza ${formatDateSr(item.scheduled_date)}`}
                    >
                      Pomeri
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={offline}
                      onClick={() => {
                        setError(null)
                        setCancelling(item)
                      }}
                      aria-label={`Otkaži odvoz ${formatDateSr(item.scheduled_date)}`}
                    >
                      Otkaži
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <RescheduleDialog target={rescheduling} today={today} onClose={() => setRescheduling(null)} />

      <ConfirmDialog
        open={cancelling !== null}
        title="Otkazati odvoz?"
        description={
          cancelling ? (
            <p>
              {cancelling.service_type.name}, {formatDateSr(cancelling.scheduled_date)}. Odvoz ostaje u istoriji kao
              otkazan termin. Ako je istog dana spojen sa redovnim odvozom, redovan odvoz ostaje.
            </p>
          ) : null
        }
        confirmLabel="Otkaži odvoz"
        cancelLabel="Nazad"
        pending={pending}
        error={error}
        onCancel={() => setCancelling(null)}
        onConfirm={() =>
          startTransition(async () => {
            if (!cancelling) return
            const result = await callAction(() => cancelOneOffAction(cancelling.id, clientId), {
              ok: false,
              message: OFFLINE_MESSAGE,
            })
            if (result.ok) setCancelling(null)
            else setError(result.message)
          })
        }
      />
    </section>
  )
}
