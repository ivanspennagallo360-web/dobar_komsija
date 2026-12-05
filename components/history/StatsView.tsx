import Link from 'next/link'

import { BarChart, type BarDatum } from '@/components/charts/BarChart'
import type { StatBucket, Stats } from '@/lib/history/types'
import { cn } from '@/lib/cn'
import {
  MONTH_NAMES_SR,
  capitalizeSr,
  formatMonthSr,
  formatWeekRangeSr,
  weekdayNameSr,
} from '@/lib/dates'
import { STAT_LABELS, STAT_PERIOD_LABELS, type StatPeriod } from '@/lib/labels'

const PERIODS: StatPeriod[] = ['dan', 'nedelja', 'mesec']

function bucketTitle(period: StatPeriod, start: string): string {
  if (period === 'dan') return `${capitalizeSr(weekdayNameSr(start))}, ${Number(start.slice(8, 10))}. ${Number(start.slice(5, 7))}.`
  if (period === 'nedelja') return formatWeekRangeSr(start)
  return capitalizeSr(formatMonthSr(start))
}

function axisLabel(period: StatPeriod, start: string): string {
  if (period === 'dan') return `${Number(start.slice(8, 10))}.`
  if (period === 'nedelja') return `${Number(start.slice(8, 10))}.${Number(start.slice(5, 7))}.`
  return MONTH_NAMES_SR[Number(start.slice(5, 7)) - 1]?.slice(0, 3) ?? ''
}

const problems = (bucket: StatBucket) => bucket.skipped + bucket.cancelled_client

/** Statistika: kartice za tekući period, grafikon kroz vreme i tabela po tipu usluge. */
export function StatsView({ stats }: { stats: Stats }) {
  const { period, current, previous, buckets, byType } = stats
  const labels = STAT_PERIOD_LABELS[period]
  const data: BarDatum[] = buckets.map((bucket) => ({
    key: bucket.start,
    axisLabel: axisLabel(period, bucket.start),
    title: bucketTitle(period, bucket.start),
    value: bucket.picked_up,
    secondary: problems(bucket),
  }))
  const delta = previous ? current.picked_up - previous.picked_up : null
  const rangeText =
    period === 'dan' ? 'poslednjih 14 dana' : period === 'nedelja' ? 'poslednjih 12 nedelja' : 'poslednjih 12 meseci'

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Period" className="flex w-full gap-1 rounded-xl bg-surface-muted p-1 sm:w-fit">
        {PERIODS.map((value) => (
          <Link
            key={value}
            href={`/istorija?pogled=statistika&period=${value}`}
            scroll={false}
            aria-current={value === period ? 'page' : undefined}
            className={cn(
              'flex min-h-10 flex-1 items-center justify-center rounded-lg px-4 text-sm font-medium transition-colors sm:flex-none',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500',
              value === period ? 'bg-surface shadow-sm ring-1 ring-border' : 'text-muted hover:text-foreground',
            )}
          >
            {STAT_PERIOD_LABELS[value].tab}
          </Link>
        ))}
      </nav>

      <section aria-label={labels.current} className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:row-span-2">
          <p className="text-sm text-muted">{labels.current} odvezeno</p>
          <p className="mt-1 text-5xl font-semibold tracking-tight">{current.picked_up}</p>
          {previous ? (
            <p className="mt-2 text-sm text-muted">
              {labels.previous}: <span className="font-medium text-foreground">{previous.picked_up}</span>
              {delta !== null && delta !== 0 ? (
                <span className="ml-1.5">
                  ({delta > 0 ? '+' : '−'}
                  {Math.abs(delta)})
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
        <StatTile label={STAT_LABELS.no_garbage} value={current.no_garbage} />
        <StatTile label={STAT_LABELS.skipped} value={current.skipped} />
        <StatTile label={STAT_LABELS.cancelled_client} value={current.cancelled_client} />
        <StatTile label={STAT_LABELS.absent} value={current.absent} />
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold">Odvezeno kroz vreme</h2>
        <p className="mb-3 text-sm text-muted">{capitalizeSr(rangeText)}; dodir na stub prikazuje brojeve.</p>
        <BarChart
          data={data}
          valueLabel={STAT_LABELS.picked_up}
          secondaryLabel="Preskočeno ili otkazano"
          description={`Odvezeno po periodu, ${rangeText}, uz broj preskočenih ili otkazanih.`}
        />
        <details className="group mt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium text-brand-700 dark:text-brand-300">
            <span className="transition-transform group-open:rotate-90">›</span>
            Tabela sa svim brojevima
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Period
                  </th>
                  {(['picked_up', 'no_garbage', 'skipped', 'cancelled_client', 'absent'] as const).map((key) => (
                    <th key={key} scope="col" className="px-2 py-2 text-right font-medium">
                      {STAT_LABELS[key]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {[...buckets].reverse().map((bucket) => (
                  <tr key={bucket.start} className="border-b border-border last:border-b-0">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      {bucketTitle(period, bucket.start)}
                    </th>
                    <td className="px-2 py-2 text-right font-medium">{bucket.picked_up}</td>
                    <td className="px-2 py-2 text-right">{bucket.no_garbage}</td>
                    <td className="px-2 py-2 text-right">{bucket.skipped}</td>
                    <td className="px-2 py-2 text-right">{bucket.cancelled_client}</td>
                    <td className="px-2 py-2 text-right">{bucket.absent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold">Po tipu usluge</h2>
        <p className="mb-3 text-sm text-muted">{labels.current}, odvezeno</p>
        {byType.every((type) => type.pickedUp === 0) ? (
          <p className="text-sm text-muted">Još nema odvoza u ovom periodu.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="tabular-nums">
              {byType
                .filter((type) => type.pickedUp > 0 || type.isActive)
                .map((type) => (
                  <tr key={type.id} className="border-b border-border last:border-b-0">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      {type.name}
                      {!type.isActive ? <span className="text-muted"> (sakriven)</span> : null}
                    </th>
                    <td className="py-2 text-right font-medium">{type.pickedUp}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-semibold">{value}</p>
    </div>
  )
}
