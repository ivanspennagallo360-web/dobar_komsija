'use client'

import { useState, useTransition, type FormEvent } from 'react'

import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Icon, Spinner } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import type { ServiceType } from '@/lib/clients/types'
import {
  addServiceTypeAction,
  moveServiceTypeAction,
  renameServiceTypeAction,
  setServiceTypeActiveAction,
  type ServiceTypeResult,
} from './actions'

const iconButton =
  'grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500 disabled:pointer-events-none disabled:opacity-35'

function ServiceTypeRow({
  type,
  isFirst,
  isLast,
}: {
  type: ServiceType
  isFirst: boolean
  isLast: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(type.name)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const run = (action: () => Promise<ServiceTypeResult>, onSuccess?: () => void) =>
    startTransition(async () => {
      setError(null)
      const result = await action()
      if (result.ok) onSuccess?.()
      else setError(result.message)
    })

  const saveName = (event: FormEvent) => {
    event.preventDefault()
    if (draft.trim() === type.name) {
      setEditing(false)
      return
    }
    run(() => renameServiceTypeAction(type.id, draft), () => setEditing(false))
  }

  return (
    <li className="py-2">
      {editing ? (
        <form onSubmit={saveName} className="flex items-center gap-2">
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setDraft(type.name)
                setEditing(false)
              }
            }}
            aria-label="Novi naziv tipa usluge"
            maxLength={60}
            autoFocus
          />
          <Button type="submit" variant="primary" size="icon" disabled={pending} aria-label="Sačuvaj naziv">
            {pending ? <Spinner /> : <Icon name="check" className="size-5" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Otkaži preimenovanje"
            onClick={() => {
              setDraft(type.name)
              setEditing(false)
              setError(null)
            }}
          >
            <Icon name="close" className="size-5" />
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className={cn('truncate font-medium', !type.is_active && 'text-muted line-through decoration-1')}>
              {type.name}
            </span>
            {!type.is_active ? (
              <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted">
                Skriven
              </span>
            ) : null}
            {pending ? <Spinner className="size-4 shrink-0 text-muted" /> : null}
          </div>
          <button
            type="button"
            className={iconButton}
            disabled={isFirst || pending}
            aria-label={`Pomeri gore: ${type.name}`}
            onClick={() => run(() => moveServiceTypeAction(type.id, 'up'))}
          >
            <Icon name="chevronUp" />
          </button>
          <button
            type="button"
            className={iconButton}
            disabled={isLast || pending}
            aria-label={`Pomeri dole: ${type.name}`}
            onClick={() => run(() => moveServiceTypeAction(type.id, 'down'))}
          >
            <Icon name="chevronDown" />
          </button>
          <button
            type="button"
            className={iconButton}
            disabled={pending}
            aria-label={`Preimenuj: ${type.name}`}
            onClick={() => {
              setDraft(type.name)
              setEditing(true)
            }}
          >
            <Icon name="pencil" />
          </button>
          <button
            type="button"
            className={iconButton}
            disabled={pending}
            aria-label={type.is_active ? `Sakrij: ${type.name}` : `Prikaži: ${type.name}`}
            title={type.is_active ? 'Sakrij (ne nudi se u novoj formi)' : 'Prikaži'}
            onClick={() => run(() => setServiceTypeActiveAction(type.id, !type.is_active))}
          >
            <Icon name={type.is_active ? 'eyeOff' : 'eye'} />
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </li>
  )
}

export function ServiceTypesManager({ serviceTypes }: { serviceTypes: ServiceType[] }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const add = (event: FormEvent) => {
    event.preventDefault()
    startTransition(async () => {
      setError(null)
      const result = await addServiceTypeAction(name)
      if (result.ok) setName('')
      else setError(result.message)
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {serviceTypes.length > 0 ? (
        <ul className="divide-y divide-border">
          {serviceTypes.map((type, index) => (
            <ServiceTypeRow
              key={type.id}
              type={type}
              isFirst={index === 0}
              isLast={index === serviceTypes.length - 1}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Još nema tipova usluga.</p>
      )}

      <form onSubmit={add} className="flex flex-col gap-1.5">
        <label htmlFor="new-service-type" className="text-sm font-medium">
          Novi tip usluge
        </label>
        <div className="flex gap-2">
          <Input
            id="new-service-type"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="npr. Baštenski otpad"
            maxLength={60}
            aria-invalid={error ? true : undefined}
          />
          <Button type="submit" variant="primary" disabled={pending || name.trim() === ''}>
            {pending ? <Spinner /> : <Icon name="plus" className="size-4" />}
            Dodaj
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  )
}
