'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Textarea'
import { Icon, type IconName } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { clientDisplayName, formatAddress } from '@/lib/clients/format'
import { PICKUP_STATUS_LABELS, SKIP_REASON_LABELS } from '@/lib/labels'
import { SKIP_NOTE_MAX } from '@/lib/pickups/schema'
import { pendingServices } from '@/lib/pickups/optimistic'
import type { RoutePickup, RouteStop, SkipReason, VisibleStatus } from '@/lib/pickups/types'
import type { ServiceChange, StatusChange } from './useRouteStops'

type StatusSheetProps = {
  stop: RouteStop | null
  /** Na ekranu Danas i za završene stanice nudi se i „Odvezeno“. */
  includePickedUp: boolean
  /** Promene po usluzi (stanica može imati više usluga istog dana). */
  onSelect: (stop: RouteStop, changes: ServiceChange[]) => void
  onClose: () => void
}

/** 'all' = sve usluge na čekanju (ili sve usluge završene stanice), inače id usluge. */
type Target = 'all' | string

function targetServices(stop: RouteStop, target: Target): RoutePickup[] {
  if (target !== 'all') return stop.services.filter((service) => service.id === target)
  const waiting = pendingServices(stop)
  return waiting.length > 0 ? waiting : stop.services
}

/** Zajednički status izabranih usluga, ili null kad se razlikuju. */
function sharedStatus(services: RoutePickup[]): VisibleStatus | null {
  const first = services[0]?.status ?? null
  return services.every((service) => service.status === first) ? first : null
}

/** Samo usluge kojima se nešto menja (isti status i razlog se ne šalju ponovo). */
function changesFor(services: RoutePickup[], change: StatusChange): ServiceChange[] {
  return services
    .filter(
      (service) =>
        service.status !== change.status ||
        (change.status === 'skipped' &&
          (service.skip_reason !== (change.skipReason ?? null) ||
            (service.skip_note ?? '') !== (change.skipNote?.trim() ?? ''))),
    )
    .map((service) => ({ ...change, id: service.id }))
}

const SKIP_REASONS: SkipReason[] = ['gate_locked', 'nobody_home', 'no_access', 'other']

type OptionProps = {
  icon: IconName
  iconClassName: string
  label: string
  hint?: string
  current?: boolean
  onClick: () => void
  trailing?: ReactNode
}

function Option({ icon, iconClassName, label, hint, current = false, onClick, trailing }: OptionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={current}
      className={cn(
        'flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 text-left transition-colors',
        'hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        'disabled:cursor-default disabled:bg-surface-muted disabled:hover:bg-surface-muted',
      )}
    >
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', iconClassName)}>
        <Icon name={icon} className="size-[18px]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{label}</span>
        {hint ? <span className="truncate text-xs text-muted">{hint}</span> : null}
      </span>
      {current ? (
        <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-muted ring-1 ring-border">
          Trenutno
        </span>
      ) : (
        (trailing ?? null)
      )}
    </button>
  )
}

/**
 * Meni statusa odvoza: Preskočeno (sa razlogom), Nema otpada, Otkazao klijent,
 * a po potrebi i Odvezeno i „Vrati na čekanje“. Nativni <dialog> kao ConfirmDialog;
 * na telefonu je donji list.
 */
export function StatusSheet({ stop, includePickedUp, onSelect, onClose }: StatusSheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const open = stop !== null

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className={cn(
        'w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/50 sm:m-auto',
        'max-sm:mx-0 max-sm:mt-auto max-sm:mb-0 max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0',
      )}
    >
      {stop ? (
        // key: novi odvoz = novo stanje (korak i razlog kreću iz početka).
        <StatusSheetContent
          key={stop.id}
          stop={stop}
          titleId={titleId}
          includePickedUp={includePickedUp}
          onSelect={onSelect}
          onClose={onClose}
        />
      ) : null}
    </dialog>
  )
}

function StatusSheetContent({
  stop,
  titleId,
  includePickedUp,
  onSelect,
  onClose,
}: Omit<StatusSheetProps, 'stop'> & { stop: RouteStop; titleId: string }) {
  const [step, setStep] = useState<'choose' | 'skip'>('choose')
  const [target, setTarget] = useState<Target>('all')
  const [reason, setReason] = useState<SkipReason | null>(null)
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState<string | null>(null)
  const noteId = useId()
  const noteRef = useRef<HTMLTextAreaElement>(null)

  const name = clientDisplayName(stop.client)
  const selected = targetServices(stop, target)
  const current = sharedStatus(selected)
  const anyDone = selected.some((service) => service.status !== 'pending')
  const several = stop.services.length > 1
  const waitingCount = pendingServices(stop).length

  const choose = (change: StatusChange) => {
    const changes = changesFor(selected, change)
    if (changes.length > 0) onSelect(stop, changes)
    onClose()
  }

  const openSkip = () => {
    const skipped = selected.find((service) => service.status === 'skipped')
    setReason(skipped?.skip_reason ?? null)
    setNote(skipped?.skip_note ?? '')
    setNoteError(null)
    setStep('skip')
  }

  const submitSkip = () => {
    if (!reason) return
    if (reason === 'other' && note.trim() === '') {
      setNoteError('Za „Drugo“ upiši razlog.')
      noteRef.current?.focus()
      return
    }
    choose({ status: 'skipped', skipReason: reason, skipNote: note })
  }

  const skippedHint =
    current === 'skipped' && selected[0]?.skip_reason
      ? `Sada: ${SKIP_REASON_LABELS[selected[0].skip_reason].toLowerCase()}`
      : 'Kapija zaključana, nema nikoga, nema pristupa…'

  return (
    <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-lg font-semibold">
            {step === 'skip' ? 'Zašto je preskočeno?' : 'Status odvoza'}
          </h2>
          <p className="mt-0.5 truncate text-sm text-muted">
            {name} · {formatAddress(stop.client)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zatvori"
          className="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Icon name="close" />
        </button>
      </div>

      {several && step === 'choose' ? (
        <div role="group" aria-label="Za koju uslugu" className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Za koju uslugu?</p>
          <div className="flex flex-wrap gap-1.5">
            <TargetButton active={target === 'all'} onClick={() => setTarget('all')}>
              {waitingCount > 0 ? `Sve na čekanju (${waitingCount})` : `Sve usluge (${stop.services.length})`}
            </TargetButton>
            {stop.services.map((service) => (
              <TargetButton key={service.id} active={target === service.id} onClick={() => setTarget(service.id)}>
                {service.service_type.name}
                {service.status !== 'pending' ? (
                  <span className="font-normal text-muted"> · {PICKUP_STATUS_LABELS[service.status].toLowerCase()}</span>
                ) : null}
              </TargetButton>
            ))}
          </div>
        </div>
      ) : null}

      {step === 'choose' ? (
        <div className="flex flex-col gap-2">
          {includePickedUp || anyDone || target !== 'all' ? (
            <Option
              icon="check"
              iconClassName="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              label={PICKUP_STATUS_LABELS.picked_up}
              current={current === 'picked_up'}
              onClick={() => choose({ status: 'picked_up' })}
            />
          ) : null}
          <Option
            icon="skip"
            iconClassName="bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
            label={PICKUP_STATUS_LABELS.skipped}
            hint={skippedHint}
            onClick={openSkip}
            trailing={<Icon name="chevronRight" className="size-4 shrink-0 text-muted" />}
          />
          <Option
            icon="trash"
            iconClassName="bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300"
            label={PICKUP_STATUS_LABELS.no_garbage}
            current={current === 'no_garbage'}
            onClick={() => choose({ status: 'no_garbage' })}
          />
          <Option
            icon="ban"
            iconClassName="bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300"
            label={PICKUP_STATUS_LABELS.cancelled}
            current={current === 'cancelled'}
            onClick={() => choose({ status: 'cancelled' })}
          />
          {anyDone ? (
            <Option
              icon="undo"
              iconClassName="bg-brand-50 text-brand-700 dark:bg-brand-400/15 dark:text-brand-300"
              label="Vrati na čekanje"
              hint="Stanica se vraća u rutu, na isto mesto"
              onClick={() => choose({ status: 'pending' })}
            />
          ) : null}
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submitSkip()
          }}
          className="flex flex-col gap-4"
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Razlog</legend>
            {SKIP_REASONS.map((value) => {
              const checked = reason === value
              return (
                <label
                  key={value}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                    'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500',
                    checked
                      ? 'border-brand-600 bg-brand-50 dark:border-brand-400 dark:bg-brand-400/10'
                      : 'border-border bg-surface hover:bg-surface-muted',
                  )}
                >
                  <input
                    type="radio"
                    name="skip_reason"
                    value={value}
                    checked={checked}
                    onChange={() => {
                      setReason(value)
                      setNoteError(null)
                      // „Drugo“ traži napomenu: kursor odmah ide u polje.
                      if (value === 'other') requestAnimationFrame(() => noteRef.current?.focus())
                    }}
                    className="size-4 accent-brand-700 dark:accent-brand-400"
                  />
                  <span className="text-sm font-medium">{SKIP_REASON_LABELS[value]}</span>
                </label>
              )
            })}
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={noteId} className="text-sm font-medium">
              Napomena
              {reason === 'other' ? (
                <span className="font-normal text-danger"> (obavezno za „Drugo“)</span>
              ) : (
                <span className="font-normal text-muted"> (nije obavezno)</span>
              )}
            </label>
            <Textarea
              id={noteId}
              ref={noteRef}
              rows={2}
              value={note}
              maxLength={SKIP_NOTE_MAX}
              onChange={(event) => {
                setNote(event.target.value)
                setNoteError(null)
              }}
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? `${noteId}-error` : undefined}
              placeholder={reason === 'other' ? 'Šta se desilo?' : 'npr. pas u dvorištu'}
            />
            {noteError ? (
              <p id={`${noteId}-error`} className="text-sm text-danger">
                {noteError}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setStep('choose')}>
              <Icon name="chevronLeft" className="size-4" />
              Nazad
            </Button>
            <Button type="submit" variant="primary" disabled={!reason}>
              <Icon name="skip" className="size-4" />
              Označi preskočeno
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

function TargetButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'min-h-10 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        active
          ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-400/10 dark:text-brand-200'
          : 'border-border bg-surface hover:bg-surface-muted',
      )}
    >
      {children}
    </button>
  )
}
