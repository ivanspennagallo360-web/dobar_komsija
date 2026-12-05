import Link from 'next/link'

import { buttonClasses } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'
import { clientDisplayName } from '@/lib/clients/format'
import { addMonthsIso, capitalizeSr, formatMonthSr } from '@/lib/dates'
import type { MonthlyReport } from '@/lib/history/types'

const navLinkClasses =
  'grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500'

export function reportHref(month: string) {
  return `/istorija?pogled=izvestaj&mesec=${month}`
}

/** Mesečni izveštaj: klijent × tip usluge, sa zbirom i preuzimanjem za Excel. */
export function MonthlyReportView({ report, currentMonth }: { report: MonthlyReport; currentMonth: string }) {
  const { month, types, rows, totals } = report
  const previous = addMonthsIso(`${month}-01`, -1).slice(0, 7)
  const next = addMonthsIso(`${month}-01`, 1).slice(0, 7)
  const canGoNext = next <= currentMonth
  const title = capitalizeSr(formatMonthSr(month))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Link href={reportHref(previous)} scroll={false} aria-label="Prethodni mesec" className={navLinkClasses}>
            <Icon name="chevronLeft" />
          </Link>
          <h2 className="min-w-40 text-center text-base font-semibold" aria-live="polite">
            {title}
            {month === currentMonth ? <span className="block text-xs font-normal text-muted">u toku</span> : null}
          </h2>
          {canGoNext ? (
            <Link href={reportHref(next)} scroll={false} aria-label="Sledeći mesec" className={navLinkClasses}>
              <Icon name="chevronRight" />
            </Link>
          ) : (
            <span className="size-11" aria-hidden="true" />
          )}
        </div>
        {rows.length > 0 ? (
          <a
            href={`/api/izvestaj?mesec=${month}`}
            download
            className={buttonClasses({ variant: 'secondary', className: 'sm:ml-auto' })}
          >
            <Icon name="download" className="size-4" />
            Preuzmi za Excel (CSV)
          </a>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          U mesecu {formatMonthSr(month)} nema završenih odvoza.
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: `${28 + types.length * 6}rem` }}>
              <caption className="sr-only">
                Izveštaj za {formatMonthSr(month)}: odvezeno po klijentu i tipu usluge
              </caption>
              <thead className="bg-surface-muted/60 text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Klijent
                  </th>
                  {types.map((type) => (
                    <th key={type.id} scope="col" className="px-3 py-2.5 text-right font-medium">
                      {type.name}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2.5 text-right font-medium text-foreground">
                    Ukupno odvezeno
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Nema otpada
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Preskočeno
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Otkazano
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((row) => (
                  <tr key={row.client.id} className="border-t border-border">
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      <Link href={`/klijenti/${row.client.id}/istorija`} className="font-medium hover:underline">
                        {clientDisplayName(row.client)}
                      </Link>
                      <span className="block truncate text-xs text-muted">{row.client.address}</span>
                    </th>
                    {types.map((type) => (
                      <td key={type.id} className="px-3 py-2.5 text-right">
                        {row.pickedUpByType[type.id] || <span className="text-muted">·</span>}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right font-semibold">{row.pickedUp}</td>
                    <td className="px-3 py-2.5 text-right">{row.noGarbage}</td>
                    <td className="px-3 py-2.5 text-right">{row.skipped}</td>
                    <td className="px-4 py-2.5 text-right">{row.cancelled}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="tabular-nums">
                <tr className="border-t-2 border-border font-semibold">
                  <th scope="row" className="px-4 py-2.5 text-left">
                    Ukupno ({rows.length})
                  </th>
                  {types.map((type) => (
                    <td key={type.id} className="px-3 py-2.5 text-right">
                      {totals.pickedUpByType[type.id] ?? 0}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-right">{totals.pickedUp}</td>
                  <td className="px-3 py-2.5 text-right">{totals.noGarbage}</td>
                  <td className="px-3 py-2.5 text-right">{totals.skipped}</td>
                  <td className="px-4 py-2.5 text-right">{totals.cancelled}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
      <p className="text-sm text-muted">
        Broje se završeni odvozi po danu odvoza. Otkazano znači da je otkazao klijent ili da je bio odsutan.
      </p>
    </div>
  )
}
