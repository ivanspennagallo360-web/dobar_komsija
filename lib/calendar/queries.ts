import 'server-only'

import { requireUser } from '@/lib/dal'
import { isIsoDate, startOfMonthIso } from '@/lib/dates'
import type { VisibleStatus } from '@/lib/pickups/types'
import { createClient } from '@/lib/supabase/server'
import type { CalendarDay, CalendarDaySummary, CalendarItemStatus } from './types'

// Kalendar: dinamički upiti iza <Suspense>, svaki prvo proverava korisnika.
// Brojeve i termine po rasporedu računa baza (calendar_month, calendar_day), istim
// pravilom kao prepare_today.

const VISIBLE = new Set<string>(['pending', 'picked_up', 'skipped', 'no_garbage', 'cancelled', 'projected'])

/** Zbirovi po danu za mesec (`month`: bilo koji dan meseca, 'YYYY-MM-DD'). */
export async function getCalendarMonth(month: string): Promise<CalendarDaySummary[]> {
  await requireUser()
  if (!isIsoDate(month)) return []

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('calendar_month', { p_month: startOfMonthIso(month) })
  if (error) throw new Error(`Učitavanje kalendara nije uspelo: ${error.message}`)

  return data.map((row) => ({
    day: row.day,
    clients: row.clients,
    done: row.done,
    skipped: row.skipped,
    cancelled: row.cancelled,
    pending: row.pending,
    oneOffs: row.one_offs,
  }))
}

/** Stavke dana i klijenti odsutni tog dana. */
export async function getCalendarDay(day: string): Promise<CalendarDay> {
  await requireUser()
  if (!isIsoDate(day)) return { day, items: [], absences: [] }

  const supabase = await createClient()
  const [itemsResult, absencesResult] = await Promise.all([
    supabase.rpc('calendar_day', { p_day: day }),
    supabase
      .from('client_absences')
      .select('id, start_date, end_date, client:clients!inner(id, client_type, full_name, company_name, address, settlement)')
      .lte('start_date', day)
      .gte('end_date', day)
      .is('client.archived_at', null)
      .order('end_date'),
  ])
  if (itemsResult.error) throw new Error(`Učitavanje dana nije uspelo: ${itemsResult.error.message}`)
  if (absencesResult.error) throw new Error(`Učitavanje odsustava nije uspelo: ${absencesResult.error.message}`)

  const items = itemsResult.data
    .filter((row) => VISIBLE.has(row.status))
    .map((row, index) => ({
      // Generisani tipovi ne znaju da su pickup_id i ostala polja termina null.
      key: (row.pickup_id as string | null) ?? `${row.schedule_id}:${index}`,
      pickupId: (row.pickup_id as string | null) ?? null,
      scheduleId: (row.schedule_id as string | null) ?? null,
      client: {
        id: row.client_id,
        client_type: row.client_type,
        full_name: row.full_name,
        company_name: (row.company_name as string | null) ?? null,
        address: row.address,
        settlement: row.settlement,
      },
      serviceType: { id: row.service_type_id, name: row.service_type_name },
      source: row.source,
      status: row.status as CalendarItemStatus | VisibleStatus,
      skipReason: row.skip_reason ?? null,
      skipNote: (row.skip_note as string | null) ?? null,
      cancelReason: row.cancel_reason ?? null,
      completedAt: (row.completed_at as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
      absent: row.absent,
      archived: row.archived,
    }))

  return {
    day,
    items,
    absences: absencesResult.data.map((row) => ({
      id: row.id,
      client: row.client,
      startDate: row.start_date,
      endDate: row.end_date,
    })),
  }
}
