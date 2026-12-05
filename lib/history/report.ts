import { clientDisplayName } from '@/lib/clients/format'
import type { Database } from '@/lib/supabase/database.types'
import type { MonthlyReport, MonthlyReportRow } from './types'

type ReportSourceRow = Database['public']['Functions']['monthly_report']['Returns'][number]

const collator = new Intl.Collator('sr-Latn')

/** Redovi iz baze (klijent × tip usluge) → tabela po klijentu sa kolonom po tipu. */
export function buildMonthlyReport(month: string, source: ReportSourceRow[]): MonthlyReport {
  const types = new Map<string, { id: string; name: string; sort: number }>()
  const rows = new Map<string, MonthlyReportRow>()

  for (const item of source) {
    if (!types.has(item.service_type_id)) {
      types.set(item.service_type_id, { id: item.service_type_id, name: item.service_type_name, sort: item.service_type_sort })
    }
    let row = rows.get(item.client_id)
    if (!row) {
      row = {
        client: {
          id: item.client_id,
          client_type: item.client_type,
          full_name: item.full_name,
          company_name: (item.company_name as string | null) ?? null,
          address: item.address,
          settlement: item.settlement,
        },
        pickedUpByType: {},
        pickedUp: 0,
        noGarbage: 0,
        skipped: 0,
        cancelled: 0,
      }
      rows.set(item.client_id, row)
    }
    row.pickedUpByType[item.service_type_id] = (row.pickedUpByType[item.service_type_id] ?? 0) + item.picked_up
    row.pickedUp += item.picked_up
    row.noGarbage += item.no_garbage
    row.skipped += item.skipped
    row.cancelled += item.cancelled
  }

  const sortedTypes = [...types.values()]
    .sort((a, b) => a.sort - b.sort || collator.compare(a.name, b.name))
    .map(({ id, name }) => ({ id, name }))
  const sortedRows = [...rows.values()].sort((a, b) =>
    collator.compare(clientDisplayName(a.client), clientDisplayName(b.client)),
  )

  const totals: MonthlyReport['totals'] = { pickedUpByType: {}, pickedUp: 0, noGarbage: 0, skipped: 0, cancelled: 0 }
  for (const row of sortedRows) {
    for (const [typeId, count] of Object.entries(row.pickedUpByType)) {
      totals.pickedUpByType[typeId] = (totals.pickedUpByType[typeId] ?? 0) + count
    }
    totals.pickedUp += row.pickedUp
    totals.noGarbage += row.noGarbage
    totals.skipped += row.skipped
    totals.cancelled += row.cancelled
  }

  return { month, types: sortedTypes, rows: sortedRows, totals }
}
