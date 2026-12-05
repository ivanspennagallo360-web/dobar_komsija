'use client'

import { useOffline } from 'next/offline'
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from 'react'

import { addAbsenceAction, endAbsenceAction, type AbsenceFormState } from '@/app/actions/absences'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Field, fieldAria } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/Textarea'
import { Icon, Spinner } from '@/components/ui/icons'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'
import type { ClientAbsence } from '@/lib/clients/types'
import { addDaysIso, addYearsIso, daysBetweenIso, formatDateSr } from '@/lib/dates'
import { pluralSr } from '@/lib/labels'
import { ABSENCE_NOTE_MAX } from '@/lib/services/schema'

type AbsenceCardProps = {
  clientId: string
  clientName: string
  archived: boolean
  absences: ClientAbsence[]
  today: string
}

function lengthLabel(absence: ClientAbsence) {
  const days = daysBetweenIso(absence.start_date, absence.end_date) + 1
  return `${days} ${pluralSr(days, ['dan', 'dana', 'dana'])}`
}

/**
 * Kartica „Odsustvo“: dok je klijent odsutan, redovni odvozi se ne prave (otkazuju se
 * kao „Klijent odsutan“), a jednokratne usluge ostaju.
 */
export function AbsenceCard({ clientId, clientName, archived, absences, today }: AbsenceCardProps) {
  const [ending, setEnding] = useState<ClientAbsence | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startEnding] = useTransition()
  const offline = useOffline()

  const current = absences.find((absence) => absence.start_date <= today && absence.end_date >= today) ?? null
  const upcoming = absences
    .filter((absence) => absence.start_date > today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const past = absences.filter((absence) => absence.end_date < today)

  const endingStarted = ending !== null && ending.start_date <= today

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted uppercase">
          <Icon name="away" className="size-4" />
          Odsustvo
        </h2>
        <AbsenceDialog clientId={clientId} clientName={clientName} today={today} disabled={archived} />
      </div>

      <div className="mt-3 flex flex-col gap-2">
        {!current && upcoming.length === 0 ? (
          <p className="text-sm text-muted">
            {archived
              ? 'Arhiviran klijent nema odsustva.'
              : 'Kad klijent nije tu (npr. odmor), redovni odvozi se za taj period ne prave.'}
          </p>
        ) : null}

        {current ? (
          <AbsenceRow
            absence={current}
            tone="current"
            title={`Odsutan do ${formatDateSr(current.end_date)}`}
            actionLabel="Završi danas"
            disabled={offline}
            onAction={() => {
              setError(null)
              setEnding(current)
            }}
          />
        ) : null}

        {upcoming.map((absence) => (
          <AbsenceRow
            key={absence.id}
            absence={absence}
            tone="upcoming"
            title={`${formatDateSr(absence.start_date)} – ${formatDateSr(absence.end_date)}`}
            actionLabel="Ukloni"
            disabled={offline}
            onAction={() => {
              setError(null)
              setEnding(absence)
            }}
          />
        ))}

        {past.length > 0 ? (
          <details className="group rounded-xl">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium text-muted hover:text-foreground">
              <Icon name="chevronRight" className="size-4 transition-transform group-open:rotate-90" />
              Prošla odsustva ({past.length})
            </summary>
            <ul className="mt-1 flex flex-col gap-1 pl-5 text-sm text-muted">
              {past.map((absence) => (
                <li key={absence.id}>
                  {formatDateSr(absence.start_date)} – {formatDateSr(absence.end_date)} · {lengthLabel(absence)}
                  {absence.note ? ` · ${absence.note}` : ''}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <ConfirmDialog
        open={ending !== null}
        title={endingStarted ? 'Završiti odsustvo danas?' : 'Ukloniti odsustvo?'}
        description={
          endingStarted ? (
            <p>
              Klijent je od danas ponovo tu. Ako je današnji odvoz bio otkazan zbog odsustva, vraća se u današnju
              rutu, a dalje važi raspored.
            </p>
          ) : (
            <p>Odsustvo još nije počelo, pa se samo briše. Odvozi po rasporedu ostaju kao do sada.</p>
          )
        }
        confirmLabel={endingStarted ? 'Završi odsustvo' : 'Ukloni odsustvo'}
        cancelLabel="Nazad"
        tone="primary"
        pending={pending}
        error={error}
        onCancel={() => setEnding(null)}
        onConfirm={() =>
          startEnding(async () => {
            if (!ending) return
            const result = await callAction(() => endAbsenceAction(ending.id, clientId), {
              ok: false,
              message: OFFLINE_MESSAGE,
            })
            if (result.ok) setEnding(null)
            else setError(result.message)
          })
        }
      />
    </section>
  )
}

function AbsenceRow({
  absence,
  tone,
  title,
  actionLabel,
  disabled,
  onAction,
}: {
  absence: ClientAbsence
  tone: 'current' | 'upcoming'
  title: string
  actionLabel: string
  disabled: boolean
  onAction: () => void
}) {
  return (
    <div
      className={
        tone === 'current'
          ? 'flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-amber-950 dark:bg-amber-500/10 dark:text-amber-100'
          : 'flex flex-wrap items-center gap-3 rounded-xl bg-surface-muted/70 p-3'
      }
    >
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm opacity-80">
          {tone === 'current' ? `Od ${formatDateSr(absence.start_date)} · ` : 'Zakazano · '}
          {lengthLabel(absence)}
          {absence.note ? ` · ${absence.note}` : ''}
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={onAction} disabled={disabled}>
        {actionLabel}
      </Button>
    </div>
  )
}

const initialState: AbsenceFormState = { status: 'idle', key: 0 }

function AbsenceDialog({
  clientId,
  clientName,
  today,
  disabled,
}: {
  clientId: string
  clientName: string
  today: string
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const offline = useOffline()
  const [start, setStart] = useState(today)

  const [state, formAction, pending] = useActionState(
    async (previous: AbsenceFormState, formData: FormData) => {
      const next = await callAction<AbsenceFormState>(() => addAbsenceAction(previous, formData), {
        status: 'error',
        key: previous.key,
        message: OFFLINE_MESSAGE,
        fieldErrors: {},
      })
      if (next.status === 'success') startTransition(() => setOpen(false))
      return next
    },
    initialState,
  )
  const errors = state.status === 'error' ? state.fieldErrors : {}

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useLayoutEffect(() => {
    return () => setOpen(false)
  }, [])

  const close = () => {
    if (!pending) setOpen(false)
  }

  const id = (name: string) => `${titleId}-${name}`

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        disabled={disabled}
        title={disabled ? 'Arhiviran klijent ne može da dobije odsustvo' : undefined}
        onClick={() => {
          setStart(today)
          setOpen(true)
        }}
      >
        <Icon name="plus" className="size-4" />
        Dodaj odsustvo
      </Button>

      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close()
        }}
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form action={formAction} noValidate className="flex flex-col gap-4 p-5">
          <input type="hidden" name="client_id" value={clientId} />
          <div>
            <h2 id={titleId} className="text-lg font-semibold">
              Dodaj odsustvo
            </h2>
            <p className="mt-0.5 truncate text-sm text-muted">{clientName}</p>
          </div>

          <p className="rounded-lg bg-surface-muted px-3 py-2.5 text-sm">
            Za to vreme se redovni odvozi ne prave (u istoriji piše „Klijent odsutan“). Zakazane jednokratne usluge
            ostaju.
          </p>

          {state.status === 'error' && Object.keys(state.fieldErrors).length === 0 ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200"
            >
              <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
              {state.message}
            </p>
          ) : null}

          <div key={state.key} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Od" htmlFor={id('start')} required error={errors.start_date}>
                <Input
                  {...fieldAria(id('start'), errors.start_date)}
                  name="start_date"
                  type="date"
                  min={today}
                  max={addYearsIso(today, 1)}
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                  required
                />
              </Field>
              <Field label="Do (uključujući)" htmlFor={id('end')} required error={errors.end_date}>
                <Input
                  {...fieldAria(id('end'), errors.end_date)}
                  name="end_date"
                  type="date"
                  min={start || today}
                  max={start ? addDaysIso(start, 365) : undefined}
                  defaultValue={addDaysIso(today, 6)}
                  required
                />
              </Field>
            </div>
            <Field label="Napomena" htmlFor={id('note')} error={errors.note}>
              <Textarea
                {...fieldAria(id('note'), errors.note)}
                name="note"
                rows={2}
                maxLength={ABSENCE_NOTE_MAX}
                placeholder="npr. na moru"
              />
            </Field>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            {offline ? <p className="text-sm text-muted sm:mr-auto">Čuvanje traži internet.</p> : null}
            <Button variant="secondary" onClick={close} disabled={pending}>
              Otkaži
            </Button>
            <Button type="submit" variant="primary" disabled={pending || offline}>
              {pending ? <Spinner /> : <Icon name="check" className="size-4" />}
              {pending ? 'Čuvam…' : 'Sačuvaj'}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  )
}
