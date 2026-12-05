'use client'

import Link from 'next/link'
import { useOffline } from 'next/offline'
import {
  startTransition,
  useActionState,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { scheduleServiceAction, type ScheduleServiceState } from '@/app/actions/services'
import { Button, buttonClasses, type ButtonSize, type ButtonVariant } from '@/components/ui/Button'
import { Field, fieldAria } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { Icon, Spinner } from '@/components/ui/icons'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'
import { clientDisplayName, clientSearchText, formatAddress } from '@/lib/clients/format'
import type { SchedulingClient, ServiceType } from '@/lib/clients/types'
import { addYearsIso, formatDateSr } from '@/lib/dates'
import { DEFAULT_SETTLEMENT, SETTLEMENTS } from '@/lib/geocoding/settlements'
import { PICKUP_NOTE_MAX } from '@/lib/pickups/schema'
import { matchesSearch, searchTokens } from '@/lib/search'

type Mode = 'existing' | 'new'
type ClientType = 'household' | 'business'

type ScheduleServiceDialogProps = {
  serviceTypes: ServiceType[]
  today: string
  /** Klijent je već izabran (stranica klijenta): nema izbora ni novog klijenta. */
  fixedClient?: { id: string; name: string }
  /** Klijenti za izbor (Predstojeće, Kalendar). */
  clients?: SchedulingClient[]
  /** Unapred izabran datum (Kalendar). */
  date?: string
  label?: string
  variant?: ButtonVariant
  size?: ButtonSize
  disabled?: boolean
  disabledReason?: string
  className?: string
}

const initialState: ScheduleServiceState = { status: 'idle', key: 0 }
const MAX_RESULTS = 8

const LOCATION_MESSAGES = {
  exact: 'Lokacija je nađena iz adrese.',
  approximate: 'Lokacija je približna (ulica ili naselje). Proveri pin na mapi.',
  none: 'Lokacija nije nađena, pa klijent nije na mapi. Postavi pin.',
} as const

/**
 * Dugme „Zakaži uslugu“ i dijalog: klijent (postojeći sa pretragom ili novi), datum,
 * tip usluge i napomena. Novi klijent se čuva sa adresom, a lokacija se traži iz adrese.
 */
export function ScheduleServiceDialog({
  serviceTypes,
  today,
  fixedClient,
  clients = [],
  date,
  label = 'Zakaži uslugu',
  variant = 'secondary',
  size = 'sm',
  disabled = false,
  disabledReason,
  className,
}: ScheduleServiceDialogProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const offline = useOffline()

  const [mode, setMode] = useState<Mode>('existing')
  const [clientId, setClientId] = useState<string | null>(fixedClient?.id ?? null)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [clientType, setClientType] = useState<ClientType>('household')
  /** Rezultat čuvanja novog klijenta: dijalog ostaje otvoren sa porukom o lokaciji. */
  const [created, setCreated] = useState<{ clientId: string; date: string; location: keyof typeof LOCATION_MESSAGES } | null>(
    null,
  )

  const [state, formAction, pending] = useActionState(
    async (previous: ScheduleServiceState, formData: FormData) => {
      const next = await callAction<ScheduleServiceState>(() => scheduleServiceAction(previous, formData), {
        status: 'error',
        key: previous.key,
        message: OFFLINE_MESSAGE,
        fieldErrors: {},
      })
      if (next.status === 'success') {
        startTransition(() => {
          if (next.newClient) {
            setCreated({ clientId: next.clientId, date: next.date, location: next.newClient.location })
          } else {
            setOpen(false)
          }
        })
      }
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

  // <Activity> sakriva stranicu: dijalog se zatvara.
  useLayoutEffect(() => {
    return () => setOpen(false)
  }, [])

  const openDialog = () => {
    setCreated(null)
    setMode('existing')
    setClientId(fixedClient?.id ?? null)
    setQuery('')
    setOpen(true)
  }

  const close = () => {
    if (!pending) setOpen(false)
  }

  const indexed = useMemo(
    () => clients.map((client) => ({ client, text: clientSearchText(client) })),
    [clients],
  )
  const results = useMemo(() => {
    const tokens = searchTokens(deferredQuery)
    if (tokens.length === 0) return []
    return indexed
      .filter((entry) => matchesSearch(entry.text, tokens))
      .slice(0, MAX_RESULTS)
      .map((entry) => entry.client)
  }, [indexed, deferredQuery])
  const selected = clientId && !fixedClient ? (clients.find((client) => client.id === clientId) ?? null) : null

  const noTypes = serviceTypes.length === 0
  const submitDisabled = pending || noTypes || offline || (mode === 'existing' && !clientId)

  return (
    <>
      <Button
        size={size}
        variant={variant}
        onClick={openDialog}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className={className}
      >
        <Icon name="calendarPlus" className="size-4" />
        {label}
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
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100%-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {created ? (
          <div className="flex flex-col gap-4 p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Icon name="check" className="size-5" />
              </span>
              <div>
                <h2 id={titleId} className="text-lg font-semibold">
                  Klijent je dodat
                </h2>
                <p className="mt-0.5 text-sm text-muted">Usluga je zakazana za {formatDateSr(created.date)}.</p>
              </div>
            </div>
            <p
              className={
                created.location === 'exact'
                  ? 'text-sm'
                  : 'rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200'
              }
            >
              {LOCATION_MESSAGES[created.location]}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={close}>
                Zatvori
              </Button>
              <Link
                href={`/klijenti/${created.clientId}/izmena`}
                onClick={() => setOpen(false)}
                className={buttonClasses({ variant: 'primary' })}
              >
                <Icon name="pin" className="size-4" />
                {created.location === 'exact' ? 'Dopuni podatke' : 'Proveri pin'}
              </Link>
            </div>
          </div>
        ) : (
          <form action={formAction} noValidate className="flex flex-col gap-4 p-5">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-lg font-semibold">
                  Zakaži uslugu
                </h2>
                {fixedClient ? <p className="mt-0.5 truncate text-sm text-muted">{fixedClient.name}</p> : null}
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Zatvori"
                className="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <Icon name="close" />
              </button>
            </div>

            {state.status === 'error' && Object.keys(state.fieldErrors).length === 0 ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200"
              >
                <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                {state.message}
              </p>
            ) : null}

            <input type="hidden" name="mode" value={fixedClient ? 'existing' : mode} />

            {fixedClient ? (
              <input type="hidden" name="client_id" value={fixedClient.id} />
            ) : (
              <div className="flex flex-col gap-3">
                <SegmentedControl
                  name="client_mode"
                  label="Klijent"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'existing', label: 'Postojeći klijent', icon: <Icon name="users" className="size-4 shrink-0" /> },
                    { value: 'new', label: 'Novi klijent', icon: <Icon name="plus" className="size-4 shrink-0" /> },
                  ]}
                />

                {mode === 'existing' ? (
                  <ExistingClientPicker
                    idPrefix={titleId}
                    selected={selected}
                    query={query}
                    results={results}
                    hasClients={clients.length > 0}
                    error={errors.client_id}
                    onQuery={setQuery}
                    onSelect={(id) => {
                      setClientId(id)
                      setQuery('')
                    }}
                    onClear={() => setClientId(null)}
                  />
                ) : (
                  <NewClientFields
                    idPrefix={titleId}
                    clientType={clientType}
                    onClientType={setClientType}
                    errors={errors}
                  />
                )}
              </div>
            )}

            {/* key: posle uspeha forma kreće iz početka. */}
            <div key={state.key} className="flex flex-col gap-4">
              <Field
                label="Datum"
                htmlFor={`${titleId}-date`}
                required
                hint="Od danas do godinu dana unapred"
                error={errors.date}
              >
                <Input
                  {...fieldAria(`${titleId}-date`, errors.date, true)}
                  name="date"
                  type="date"
                  min={today}
                  max={addYearsIso(today, 1)}
                  defaultValue={date && date >= today ? date : today}
                  required
                />
              </Field>

              <Field label="Tip usluge" htmlFor={`${titleId}-type`} required error={errors.service_type_id}>
                <Select
                  {...fieldAria(`${titleId}-type`, errors.service_type_id)}
                  name="service_type_id"
                  defaultValue={serviceTypes[0]?.id ?? ''}
                  required
                >
                  {noTypes ? (
                    <option value="" disabled>
                      Nema aktivnih tipova usluga
                    </option>
                  ) : null}
                  {serviceTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Napomena" htmlFor={`${titleId}-notes`} error={errors.notes}>
                <Textarea
                  {...fieldAria(`${titleId}-notes`, errors.notes)}
                  name="notes"
                  rows={2}
                  maxLength={PICKUP_NOTE_MAX}
                  placeholder="npr. stari ormar ispred ulaza"
                />
              </Field>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              {offline ? <p className="text-sm text-muted sm:mr-auto">Zakazivanje traži internet.</p> : null}
              <Button variant="secondary" onClick={close} disabled={pending}>
                Otkaži
              </Button>
              <Button type="submit" variant="primary" disabled={submitDisabled}>
                {pending ? <Spinner /> : <Icon name={offline ? 'wifiOff' : 'check'} className="size-4" />}
                {pending ? 'Zakazujem…' : offline ? 'Traži internet' : 'Zakaži'}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </>
  )
}

function ExistingClientPicker({
  idPrefix,
  selected,
  query,
  results,
  hasClients,
  error,
  onQuery,
  onSelect,
  onClear,
}: {
  idPrefix: string
  selected: SchedulingClient | null
  query: string
  results: SchedulingClient[]
  hasClients: boolean
  error?: string
  onQuery: (value: string) => void
  onSelect: (id: string) => void
  onClear: () => void
}) {
  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-brand-300 bg-brand-50/60 p-3 dark:border-brand-700 dark:bg-brand-400/10">
        <input type="hidden" name="client_id" value={selected.id} />
        <Icon name={selected.client_type === 'business' ? 'briefcase' : 'home'} className="size-5 shrink-0 text-brand-700 dark:text-brand-300" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{clientDisplayName(selected)}</p>
          <p className="truncate text-sm text-muted">{formatAddress(selected)}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClear}>
          Promeni
        </Button>
      </div>
    )
  }

  const searchId = `${idPrefix}-search`
  return (
    <Field
      label="Klijent"
      htmlFor={searchId}
      required
      hint={hasClients ? 'Ime, firma, adresa ili telefon' : 'Još nema klijenata: izaberi „Novi klijent“.'}
      error={error}
    >
      <Input
        {...fieldAria(searchId, error, true)}
        type="search"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="Pretraži klijente"
        autoComplete="off"
        disabled={!hasClients}
      />
      {query.trim() !== '' ? (
        results.length > 0 ? (
          <ul className="mt-1 flex max-h-60 flex-col overflow-y-auto rounded-xl border border-border">
            {results.map((client) => (
              <li key={client.id} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  onClick={() => onSelect(client.id)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500"
                >
                  <Icon
                    name={client.client_type === 'business' ? 'briefcase' : 'home'}
                    className="size-4 shrink-0 text-muted"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{clientDisplayName(client)}</span>
                    <span className="block truncate text-sm text-muted">{formatAddress(client)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Nema klijenta za „{query.trim()}“.</p>
        )
      ) : null}
    </Field>
  )
}

function NewClientFields({
  idPrefix,
  clientType,
  onClientType,
  errors,
}: {
  idPrefix: string
  clientType: ClientType
  onClientType: (value: ClientType) => void
  errors: Partial<Record<string, string>>
}) {
  const id = (name: string) => `${idPrefix}-${name}`
  const isBusiness = clientType === 'business'
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
      <SegmentedControl
        name="client_type"
        label="Tip klijenta"
        size="sm"
        value={clientType}
        onChange={onClientType}
        options={[
          { value: 'household', label: 'Domaćinstvo', icon: <Icon name="home" className="size-4 shrink-0" /> },
          { value: 'business', label: 'Firma', icon: <Icon name="briefcase" className="size-4 shrink-0" /> },
        ]}
      />
      {isBusiness ? (
        <Field label="Naziv firme" htmlFor={id('company')} required error={errors.company_name}>
          <Input
            {...fieldAria(id('company'), errors.company_name)}
            name="company_name"
            autoComplete="organization"
            maxLength={120}
          />
        </Field>
      ) : null}
      <Field
        label={isBusiness ? 'Kontakt osoba' : 'Ime i prezime'}
        htmlFor={id('name')}
        required
        error={errors.full_name}
      >
        <Input {...fieldAria(id('name'), errors.full_name)} name="full_name" autoComplete="name" maxLength={120} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <Field label="Ulica i broj" htmlFor={id('address')} required error={errors.address}>
          <Input
            {...fieldAria(id('address'), errors.address)}
            name="address"
            autoComplete="street-address"
            placeholder="npr. Kralja Petra I 12"
            maxLength={200}
          />
        </Field>
        <Field label="Naselje" htmlFor={id('settlement')} required error={errors.settlement}>
          <Input
            {...fieldAria(id('settlement'), errors.settlement)}
            name="settlement"
            list={id('settlements')}
            defaultValue={DEFAULT_SETTLEMENT}
            autoComplete="address-level2"
            maxLength={80}
          />
          <datalist id={id('settlements')}>
            {SETTLEMENTS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label="Telefon" htmlFor={id('phone')} error={errors.phone} hint="Nije obavezno">
        <Input
          {...fieldAria(id('phone'), errors.phone, true)}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="06x xxx xxxx"
        />
      </Field>
      <p className="text-xs text-muted">Ostale podatke (sprat, interfon, raspored) možeš dopuniti kasnije na stranici klijenta.</p>
    </div>
  )
}
