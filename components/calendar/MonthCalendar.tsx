import Link from 'next/link'

import { Icon } from '@/components/ui/icons'
import type { CalendarDaySummary } from '@/lib/calendar/types'
import { cn } from '@/lib/cn'
import { addMonthsIso, capitalizeSr, formatDayMonthSr, formatMonthSr, monthGrid } from '@/lib/dates'
import { pluralSr } from '@/lib/labels'

const WEEKDAY_SHORT = ['Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub', 'Ned'] as const

type MonthCalendarProps = {
  /** 'YYYY-MM' */
  month: string
  today: string
  selected: string | null
  days: CalendarDaySummary[]
}

export function calendarHref(month: string, day?: string | null) {
  const params = new URLSearchParams({ mesec: month })
  if (day) params.set('dan', day)
  return `/kalendar?${params}`
}

type DayState = 'done' | 'problem' | 'open' | 'none'

function dayState(summary: CalendarDaySummary | undefined, isPast: boolean): DayState {
  if (!summary || summary.clients === 0) return 'none'
  if (!isPast) return 'open'
  if (summary.skipped > 0 || summary.cancelled > 0) return 'problem'
  if (summary.pending === 0) return 'done'
  return 'open'
}

function ariaLabel(date: string, summary: CalendarDaySummary | undefined, state: DayState) {
  const parts = [formatDayMonthSr(date)]
  const clients = summary?.clients ?? 0
  parts.push(clients === 0 ? 'nema klijenata' : `${clients} ${pluralSr(clients, ['klijent', 'klijenta', 'klijenata'])}`)
  if (state === 'done') parts.push('sve završeno')
  if (state === 'problem') parts.push('ima preskočenih ili otkazanih')
  return parts.join(', ')
}

/** Mesečni prikaz: broj klijenata po danu; dodir na dan otvara njegov spisak. */
export function MonthCalendar({ month, today, selected, days }: MonthCalendarProps) {
  const byDay = new Map(days.map((summary) => [summary.day, summary]))
  const previous = addMonthsIso(`${month}-01`, -1).slice(0, 7)
  const next = addMonthsIso(`${month}-01`, 1).slice(0, 7)

  return (
    <section aria-label="Mesec" className="rounded-2xl border border-border bg-surface p-3 shadow-xs sm:p-4">
      <div className="mb-3 flex items-center gap-1">
        <Link
          href={calendarHref(previous)}
          scroll={false}
          aria-label="Prethodni mesec"
          className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Icon name="chevronLeft" />
        </Link>
        <h2 className="min-w-0 flex-1 text-center text-base font-semibold" aria-live="polite">
          {capitalizeSr(formatMonthSr(month))}
        </h2>
        <Link
          href={calendarHref(next)}
          scroll={false}
          aria-label="Sledeći mesec"
          className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Icon name="chevronRight" />
        </Link>
        <Link
          href={calendarHref(today.slice(0, 7), today)}
          scroll={false}
          className="ml-1 inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          Danas
        </Link>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center" role="presentation">
        {WEEKDAY_SHORT.map((label) => (
          <div key={label} aria-hidden="true" className="pb-1 text-xs font-medium text-muted">
            {label}
          </div>
        ))}
        {monthGrid(month).map(({ date, inMonth }) => {
          const summary = byDay.get(date)
          const isPast = date < today
          const state = dayState(summary, isPast)
          const isToday = date === today
          const isSelected = date === selected
          const clients = summary?.clients ?? 0
          return (
            <Link
              key={date}
              href={calendarHref(date.slice(0, 7), date)}
              scroll={false}
              aria-label={`${ariaLabel(date, summary, state)}${isSelected ? ', izabran' : ''}`}
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'relative flex min-h-12 flex-col items-center justify-start gap-0.5 rounded-lg px-0.5 pt-1.5 pb-1 transition-colors sm:min-h-16',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500',
                isSelected
                  ? 'bg-brand-700 text-white dark:bg-brand-400 dark:text-brand-950'
                  : 'hover:bg-surface-muted',
                !inMonth && !isSelected && 'opacity-40',
                isToday && !isSelected && 'ring-2 ring-brand-500 ring-inset',
              )}
            >
              <span className={cn('text-sm leading-none tabular-nums', isToday ? 'font-bold' : 'font-medium')}>
                {Number(date.slice(8, 10))}
              </span>
              {clients > 0 ? (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums',
                    isSelected
                      ? 'bg-white/20'
                      : isPast
                        ? 'text-muted'
                        : 'bg-brand-50 text-brand-800 dark:bg-brand-400/15 dark:text-brand-200',
                  )}
                >
                  {clients}
                </span>
              ) : null}
              {state === 'done' ? (
                <Icon
                  name="check"
                  className={cn(
                    'absolute top-1 right-1 size-3',
                    isSelected ? 'text-white dark:text-brand-950' : 'text-emerald-600 dark:text-emerald-400',
                  )}
                />
              ) : state === 'problem' ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-amber-500 dark:bg-amber-400"
                />
              ) : null}
            </Link>
          )
        })}
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="rounded-full bg-brand-50 px-1.5 font-semibold text-brand-800 dark:bg-brand-400/15 dark:text-brand-200">
            7
          </span>
          broj klijenata
        </li>
        <li className="flex items-center gap-1.5">
          <Icon name="check" className="size-3 text-emerald-600 dark:text-emerald-400" />
          sve završeno
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
          preskočeno ili otkazano
        </li>
      </ul>
    </section>
  )
}
