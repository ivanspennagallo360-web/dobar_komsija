'use client'

import Link from 'next/link'
import { useDeferredValue, useMemo, useState } from 'react'

import { buttonClasses } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Select } from '@/components/ui/Select'
import { Icon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { clientSearchText } from '@/lib/clients/format'
import type { ClientListItem } from '@/lib/clients/types'
import { WEEKDAYS, pluralSr } from '@/lib/labels'
import { matchesSearch, searchTokens } from '@/lib/search'
import { ClientCard } from './ClientCard'

type Tab = 'active' | 'archived'
type TypeFilter = 'all' | 'household' | 'business'
type DayFilter = 'all' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | 'interval' | 'none'

type ClientsBrowserProps = {
  clients: ClientListItem[]
  /** Početni filter iz URL-a, npr. ?filter=bez-lokacije sa početne. */
  initialFilter?: 'bez-lokacije'
}

function matchesDay(client: ClientListItem, day: DayFilter) {
  const schedule = client.schedule
  if (day === 'all') return true
  if (day === 'none') return schedule === null
  if (day === 'interval') return schedule?.recurrence_type === 'interval'
  return schedule?.recurrence_type === 'weekly' && (schedule.weekdays ?? []).includes(Number(day))
}

/** Lista klijenata: filtriranje u memoriji (trenutno za ~100 klijenata). */
export function ClientsBrowser({ clients, initialFilter }: ClientsBrowserProps) {
  const [tab, setTab] = useState<Tab>('active')
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [dayFilter, setDayFilter] = useState<DayFilter>('all')
  const [withoutLocation, setWithoutLocation] = useState(initialFilter === 'bez-lokacije')
  const [absentOnly, setAbsentOnly] = useState(false)
  const deferredQuery = useDeferredValue(query)

  const indexed = useMemo(
    () => clients.map((client) => ({ client, text: clientSearchText(client) })),
    [clients],
  )

  const activeCount = useMemo(() => clients.filter((c) => c.archived_at === null).length, [clients])
  const archivedCount = clients.length - activeCount

  const results = useMemo(() => {
    const tokens = searchTokens(deferredQuery)
    return indexed
      .filter(({ client, text }) => {
        if ((client.archived_at === null) !== (tab === 'active')) return false
        if (typeFilter !== 'all' && client.client_type !== typeFilter) return false
        if (!matchesDay(client, dayFilter)) return false
        if (withoutLocation && client.latitude !== null) return false
        if (absentOnly && client.absent_until === null) return false
        return tokens.length === 0 || matchesSearch(text, tokens)
      })
      .map(({ client }) => client)
  }, [indexed, deferredQuery, tab, typeFilter, dayFilter, withoutLocation, absentOnly])

  const absentCount = useMemo(
    () => clients.filter((client) => client.archived_at === null && client.absent_until !== null).length,
    [clients],
  )
  const hasFilters =
    query.trim() !== '' || typeFilter !== 'all' || dayFilter !== 'all' || withoutLocation || absentOnly

  const resetFilters = () => {
    setQuery('')
    setTypeFilter('all')
    setDayFilter('all')
    setWithoutLocation(false)
    setAbsentOnly(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Aktivni ili arhivirani klijenti" className="flex gap-1 rounded-xl bg-surface-muted p-1">
        {(
          [
            ['active', 'Aktivni', activeCount],
            ['archived', 'Arhiva', archivedCount],
          ] as const
        ).map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              'flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500',
              tab === value ? 'bg-surface shadow-sm ring-1 ring-border' : 'text-muted hover:text-foreground',
            )}
          >
            {label}
            <span className="rounded-full bg-surface-muted px-1.5 text-xs tabular-nums text-muted">{count}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Traži po imenu, firmi, adresi ili telefonu"
            aria-label="Pretraga klijenata"
            autoComplete="off"
            enterKeyHint="search"
            className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-10 text-base shadow-xs placeholder:text-muted/80 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/25 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="sm:w-44">
            <Select
              aria-label="Tip klijenta"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
            >
              <option value="all">Svi tipovi</option>
              <option value="household">Domaćinstva</option>
              <option value="business">Firme</option>
            </Select>
          </div>
          <div className="sm:w-48">
            <Select
              aria-label="Dan odvoza"
              value={dayFilter}
              onChange={(event) => setDayFilter(event.target.value as DayFilter)}
            >
              <option value="all">Svi dani</option>
              {WEEKDAYS.map((day) => (
                <option key={day.value} value={String(day.value)}>
                  {day.name}
                </option>
              ))}
              <option value="interval">Na N dana</option>
              <option value="none">Bez rasporeda</option>
            </Select>
          </div>
          <Chip checked={withoutLocation} onChange={setWithoutLocation} className="col-span-2 justify-center sm:col-span-1">
            <Icon name="pinOff" className="size-4" />
            Bez lokacije
          </Chip>
          {absentCount > 0 || absentOnly ? (
            <Chip checked={absentOnly} onChange={setAbsentOnly} className="col-span-2 justify-center sm:col-span-1">
              <Icon name="away" className="size-4" />
              Odsutni
              <span className="tabular-nums opacity-80">{absentCount}</span>
            </Chip>
          ) : null}
          {hasFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="col-span-2 min-h-11 rounded-lg px-3 text-sm font-medium text-brand-700 hover:bg-surface-muted sm:col-span-1 dark:text-brand-300"
            >
              Poništi filtere
            </button>
          ) : null}
        </div>
      </div>

      <p className="text-sm text-muted" aria-live="polite">
        {results.length} {pluralSr(results.length, ['klijent', 'klijenta', 'klijenata'])}
      </p>

      {results.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {results.map((client) => (
            <ClientCard key={client.id} client={client} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <Icon name="users" className="size-8 text-muted" />
          {clients.length === 0 ? (
            <>
              <p className="font-medium">Još nema klijenata.</p>
              <Link href="/klijenti/novi" className={buttonClasses({ variant: 'primary' })}>
                <Icon name="plus" className="size-4" />
                Dodaj prvog klijenta
              </Link>
            </>
          ) : tab === 'archived' && !hasFilters ? (
            <p className="text-muted">Arhiva je prazna.</p>
          ) : (
            <>
              <p className="text-muted">Nijedan klijent ne odgovara pretrazi i filterima.</p>
              {hasFilters ? (
                <button type="button" onClick={resetFilters} className={buttonClasses({ variant: 'secondary' })}>
                  Poništi filtere
                </button>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  )
}
