import { formatDateSr } from '@/lib/dates'
import { WEEKDAYS, pluralSr } from '@/lib/labels'
import type { ClientSchedule } from '@/lib/clients/types'

type ScheduleShape = Pick<
  ClientSchedule,
  'recurrence_type' | 'weekdays' | 'interval_days' | 'anchor_date' | 'is_active'
> & { service_type?: { name: string } | null }

const WORKDAYS = [1, 2, 3, 4, 5]

function sortedDays(weekdays: number[] | null): number[] {
  return [...new Set(weekdays ?? [])].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b)
}

function joinSr(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} i ${parts[parts.length - 1]}`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** „svakog ponedeljka i četvrtka“, „svakog ponedeljka i svake srede“. */
function describeWeekdays(weekdays: number[] | null): string {
  const days = sortedDays(weekdays)
  if (days.length === 7) return 'svaki dan'
  if (days.length === 5 && WORKDAYS.every((d) => days.includes(d))) return 'svakog radnog dana'

  let previousFeminine: boolean | null = null
  const parts = days.map((value) => {
    const day = WEEKDAYS[value - 1]
    const needsDeterminer = previousFeminine !== day.feminine
    previousFeminine = day.feminine
    return needsDeterminer ? `${day.feminine ? 'svake' : 'svakog'} ${day.genitive}` : day.genitive
  })
  return joinSr(parts)
}

/** „na svaka 3 dana“, „na svakih 7 dana“, „na svaki 21 dan“. */
function describeInterval(days: number): string {
  const form = pluralSr(days, ['svaki', 'svaka', 'svakih'])
  const noun = pluralSr(days, ['dan', 'dana', 'dana'])
  return `na ${form} ${days} ${noun}`
}

/**
 * Raspored rečima, npr. „Svakog ponedeljka i četvrtka · Redovan otpad“
 * ili „Na svaka 3 dana od 5. 12. 2026. · Krupni otpad“.
 */
export function describeSchedule(schedule: ScheduleShape | null): string {
  if (!schedule) return 'Bez redovnog odvoza'

  let text: string
  if (schedule.recurrence_type === 'weekly') {
    text = describeWeekdays(schedule.weekdays)
  } else {
    text = describeInterval(schedule.interval_days ?? 0)
    if (schedule.anchor_date) text += ` od ${formatDateSr(schedule.anchor_date)}`
  }

  text = capitalize(text)
  if (schedule.service_type?.name) text += ` · ${schedule.service_type.name}`
  if (!schedule.is_active) text += ' (pauzirano)'
  return text
}

/** Kratko, za karticu u listi: „Pon, Čet · Redovan otpad“, „Na 3 dana · Šut“. */
export function describeScheduleShort(schedule: ScheduleShape | null): string {
  if (!schedule) return 'Bez redovnog odvoza'

  let text: string
  if (schedule.recurrence_type === 'weekly') {
    const days = sortedDays(schedule.weekdays)
    text = days.length === 7 ? 'Svaki dan' : days.map((d) => WEEKDAYS[d - 1].short).join(', ')
  } else {
    text = `Na ${schedule.interval_days ?? '?'} ${pluralSr(schedule.interval_days ?? 0, ['dan', 'dana', 'dana'])}`
  }

  if (schedule.service_type?.name) text += ` · ${schedule.service_type.name}`
  if (!schedule.is_active) text += ' (pauzirano)'
  return text
}
