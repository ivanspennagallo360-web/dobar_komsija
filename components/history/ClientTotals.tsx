'use client'

import Link from 'next/link'
import { useDeferredValue, useMemo, useState } from 'react'

import { Chip } from '@/components/ui/Chip'
import { Select } from '@/components/ui/Select'
import { Icon } from '@/components/ui/icons'
import { clientDisplayName } from '@/lib/clients/format'
import { formatDateSr } from '@/lib/dates'
import type { ClientTotal } from '@/lib/history/types'
import { matchesSearch, normalizeForSearch, searchTokens } from '@/lib/search'

type Sort = 'total' | 'month' | 'name'

/** Zbir odvoza po klijentu: pretraga, arhivirani na zahtev i sortiranje. */
export function ClientTotals({ totals }: { totals: ClientTotal[] }) {
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [sort, setSort] = useState<Sort>('total')
  const deferredQuery = useDeferredValue(query)

  const archivedCount = totals.filter((row) => row.archived).length

  const rows = useMemo(() => {
    const tokens = searchTokens(deferredQuery)
    const filtered = totals.filter((row) => {
      if (row.archived && !showArchived) return false
      if (tokens.length === 0) return true
      const text = normalizeForSearch(
        [row.client.full_name, row.client.company_name, row.client.address, row.client.settlement].join(' '),
      )
      return matchesSearch(text, tokens)
    })
    const byName = (a: ClientTotal, b: ClientTotal) =>
      clientDisplayName(a.client).localeCompare(clientDisplayName(b.client), 'sr-Latn')
    return filtered.sort((a, b) => {
      if (sort === 'name') return byName(a, b)
      const diff = sort === 'total' ? b.totalPickedUp - a.totalPickedUp : b.monthPickedUp - a.monthPickedUp
      return diff !== 0 ? diff : byName(a, b)
    })
  }, [totals, deferredQuery, showArchived, sort])

  const sum = rows.reduce(
    (acc, row) => ({ total: acc.total + row.totalPickedUp, month: acc.month + row.monthPickedUp }),
    { total: 0, month: 0 },
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:flex-1">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Traži po imenu, firmi ili adresi"
            aria-label="Pretraga klijenata"
            autoComplete="off"
            enterKeyHint="search"
            className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-10 text-base shadow-xs placeholder:text-muted/80 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/25 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <div className="flex-1 sm:w-48 sm:flex-none">
            <Select aria-label="Redosled" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="total">Najviše odvoza ukupno</option>
              <option value="month">Najviše ovog meseca</option>
              <option value="name">Po imenu</option>
            </Select>
          </div>
          {archivedCount > 0 ? (
            <Chip checked={showArchived} onChange={setShowArchived}>
              Arhivirani {archivedCount}
            </Chip>
          ) : null}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          {totals.length === 0 ? 'Još nema klijenata.' : 'Nijedan klijent ne odgovara pretrazi.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-surface-muted/60 text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Klijent
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Ukupno odvezeno
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Ovog meseca
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Preskočeno
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Poslednji odvoz
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((row) => (
                  <tr key={row.client.id} className="border-t border-border hover:bg-surface-muted/50">
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      <Link
                        href={`/klijenti/${row.client.id}/istorija`}
                        className="font-medium hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
                      >
                        {clientDisplayName(row.client)}
                      </Link>
                      <span className="block truncate text-xs text-muted">
                        {row.client.address}
                        {row.archived ? ' · arhiviran' : ''}
                      </span>
                    </th>
                    <td className="px-3 py-2.5 text-right text-base font-semibold">{row.totalPickedUp}</td>
                    <td className="px-3 py-2.5 text-right">{row.monthPickedUp}</td>
                    <td className="px-3 py-2.5 text-right">{row.skipped}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap text-muted">
                      {row.lastPickedUp ? formatDateSr(row.lastPickedUp) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="tabular-nums">
                <tr className="border-t-2 border-border font-semibold">
                  <th scope="row" className="px-4 py-2.5 text-left">
                    Ukupno ({rows.length})
                  </th>
                  <td className="px-3 py-2.5 text-right">{sum.total}</td>
                  <td className="px-3 py-2.5 text-right">{sum.month}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
