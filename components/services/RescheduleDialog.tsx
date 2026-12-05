'use client'

import { useOffline } from 'next/offline'
import { useEffect, useId, useRef, useState, useTransition } from 'react'

import { rescheduleServiceAction } from '@/app/actions/services'
import { Button } from '@/components/ui/Button'
import { Field, fieldAria } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { Icon, Spinner } from '@/components/ui/icons'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'
import { addYearsIso, formatDateSr } from '@/lib/dates'

export type RescheduleTarget = {
  id: string
  clientId: string
  date: string
  /** Npr. „Krupni otpad · Petar Petrović“. */
  title: string
}

type RescheduleDialogProps = {
  target: RescheduleTarget | null
  today: string
  onClose: () => void
}

/** „Pomeri datum“ jednokratne usluge na čekanju. */
export function RescheduleDialog({ target, today, onClose }: RescheduleDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const open = target !== null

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
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      {target ? (
        // key: nova usluga = nova forma.
        <RescheduleForm key={target.id} target={target} today={today} titleId={titleId} onClose={onClose} />
      ) : null}
    </dialog>
  )
}

function RescheduleForm({
  target,
  today,
  titleId,
  onClose,
}: {
  target: RescheduleTarget
  today: string
  titleId: string
  onClose: () => void
}) {
  const [date, setDate] = useState(target.date)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const offline = useOffline()
  const inputId = `${titleId}-date`

  const submit = () => {
    if (date === target.date) {
      onClose()
      return
    }
    if (!date || date < today || date > addYearsIso(today, 1)) {
      setError(`Izaberi datum od danas do ${formatDateSr(addYearsIso(today, 1))}.`)
      return
    }
    startTransition(async () => {
      const result = await callAction(() => rescheduleServiceAction(target.id, date, target.clientId), {
        ok: false,
        message: OFFLINE_MESSAGE,
      })
      if (result.ok) onClose()
      else setError(result.message)
    })
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      className="flex flex-col gap-4 p-5"
    >
      <div>
        <h2 id={titleId} className="text-lg font-semibold">
          Pomeri datum
        </h2>
        <p className="mt-0.5 text-sm text-muted">{target.title}</p>
      </div>
      <Field label="Novi datum" htmlFor={inputId} required error={error ?? undefined} hint={`Sada: ${formatDateSr(target.date)}`}>
        <Input
          {...fieldAria(inputId, error ?? undefined, true)}
          type="date"
          value={date}
          min={today}
          max={addYearsIso(today, 1)}
          onChange={(event) => {
            setDate(event.target.value)
            setError(null)
          }}
          required
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        {offline ? <p className="text-sm text-muted sm:mr-auto">Pomeranje traži internet.</p> : null}
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Otkaži
        </Button>
        <Button type="submit" variant="primary" disabled={pending || offline}>
          {pending ? <Spinner /> : <Icon name="calendar" className="size-4" />}
          {pending ? 'Pomeram…' : 'Pomeri'}
        </Button>
      </div>
    </form>
  )
}
