import 'server-only'

import { requireUser } from '@/lib/dal'
import { addDaysIso, addMonthsIso, isIsoMonth, startOfIsoWeek, startOfMonthIso, todayInBelgrade } from '@/lib/dates'
import type { StatPeriod } from '@/lib/labels'
import { createClient } from '@/lib/supabase/server'
import { buildMonthlyReport } from './report'
import type { ClientTotal, MonthlyReport, StatBucket, Stats } from './types'

// Istorija: brojeve računa baza (pickup_stats, client_pickup_totals, monthly_report).
// „Odvoz“ je picked_up; dan je scheduled_date; spojeni, otkazivanja zbog arhive i
// otkazane jednokratne usluge se ne broje.

const BUCKETS: Record<StatPeriod, { bucket: 'day' | 'week' | 'month'; from: (today: string) => string }> = {
  // Poslednjih 14 dana, 12 nedelja ili 12 meseci, zaključno sa tekućim.
  dan: { bucket: 'day', from: (today) => addDaysIso(today, -13) },
  nedelja: { bucket: 'week', from: (today) => addDaysIso(startOfIsoWeek(today), -7 * 11) },
  mesec: { bucket: 'month', from: (today) => addMonthsIso(today, -11) },
}

export async function getStats(period: StatPeriod): Promise<Stats> {
  await requireUser()
  const supabase = await createClient()
  const today = todayInBelgrade()
  const config = BUCKETS[period]
  const from = config.from(today)

  const [statsResult, typesResult] = await Promise.all([
    supabase.rpc('pickup_stats', { p_from: from, p_to: today, p_bucket: config.bucket }),
    // Po tipu usluge: za tekući period.
    supabase.rpc('pickup_stats_by_type', {
      p_from:
        period === 'dan' ? today : period === 'nedelja' ? startOfIsoWeek(today) : startOfMonthIso(today),
      p_to: today,
    }),
  ])
  if (statsResult.error) throw new Error(`Učitavanje statistike nije uspelo: ${statsResult.error.message}`)
  if (typesResult.error) throw new Error(`Učitavanje statistike nije uspelo: ${typesResult.error.message}`)

  const buckets: StatBucket[] = statsResult.data.map((row) => ({
    start: row.period_start,
    picked_up: row.picked_up,
    no_garbage: row.no_garbage,
    skipped: row.skipped,
    cancelled_client: row.cancelled_client,
    absent: row.absent,
  }))
  const empty: StatBucket = { start: today, picked_up: 0, no_garbage: 0, skipped: 0, cancelled_client: 0, absent: 0 }

  return {
    period,
    buckets,
    current: buckets.at(-1) ?? empty,
    previous: buckets.length >= 2 ? buckets[buckets.length - 2] : null,
    byType: typesResult.data.map((row) => ({
      id: row.service_type_id,
      name: row.service_type_name,
      isActive: row.is_active,
      pickedUp: row.picked_up,
    })),
  }
}

/** Zbir po klijentu (i arhivirani), po imenu. */
export async function getClientTotals(): Promise<ClientTotal[]> {
  await requireUser()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('client_pickup_totals')
  if (error) throw new Error(`Učitavanje zbira po klijentu nije uspelo: ${error.message}`)

  return data.map((row) => ({
    client: {
      id: row.client_id,
      client_type: row.client_type,
      full_name: row.full_name,
      company_name: (row.company_name as string | null) ?? null,
      address: row.address,
      settlement: row.settlement,
    },
    archived: row.archived,
    totalPickedUp: row.total_picked_up,
    monthPickedUp: row.month_picked_up,
    skipped: row.skipped,
    noGarbage: row.no_garbage,
    cancelled: row.cancelled,
    lastPickedUp: (row.last_picked_up as string | null) ?? null,
  }))
}

/** Mesečni izveštaj po klijentu i tipu usluge (`month`: 'YYYY-MM'). */
export async function getMonthlyReport(month: string): Promise<MonthlyReport> {
  await requireUser()
  if (!isIsoMonth(month)) return buildMonthlyReport(month, [])

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('monthly_report', { p_month: `${month}-01` })
  if (error) throw new Error(`Učitavanje izveštaja nije uspelo: ${error.message}`)
  return buildMonthlyReport(month, data)
}
