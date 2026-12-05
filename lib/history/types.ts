import type { StatPeriod } from '@/lib/labels'
import type { ServiceClient } from '@/lib/pickups/types'

export type StatCounts = {
  picked_up: number
  no_garbage: number
  skipped: number
  cancelled_client: number
  absent: number
}

/** Jedan stub grafikona: dan, nedelja (od ponedeljka) ili mesec. */
export type StatBucket = StatCounts & {
  /** Prvi dan perioda, 'YYYY-MM-DD'. */
  start: string
}

export type StatsByType = { id: string; name: string; isActive: boolean; pickedUp: number }[]

export type Stats = {
  period: StatPeriod
  /** Od najstarijeg do tekućeg perioda. */
  buckets: StatBucket[]
  current: StatBucket
  previous: StatBucket | null
  byType: StatsByType
}

export type ClientTotal = {
  client: ServiceClient
  archived: boolean
  totalPickedUp: number
  monthPickedUp: number
  skipped: number
  noGarbage: number
  cancelled: number
  lastPickedUp: string | null
}

export type MonthlyReportRow = {
  client: ServiceClient
  /** Odvezeno po tipu usluge (ključ: id tipa). */
  pickedUpByType: Record<string, number>
  pickedUp: number
  noGarbage: number
  skipped: number
  cancelled: number
}

export type MonthlyReport = {
  /** 'YYYY-MM' */
  month: string
  /** Tipovi usluga koji se pojavljuju u mesecu, po redosledu iz Podešavanja. */
  types: { id: string; name: string }[]
  rows: MonthlyReportRow[]
  totals: Omit<MonthlyReportRow, 'client'>
}
