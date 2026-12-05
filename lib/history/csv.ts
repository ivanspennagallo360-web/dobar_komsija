import { clientDisplayName, clientSecondaryName } from '@/lib/clients/format'
import type { MonthlyReport } from './types'

// CSV za Excel: UTF-8 sa BOM (da se vide č, ć, š), separator ';', redovi CRLF.

const BOM = '\uFEFF'

/**
 * Jedna ćelija: navodnici kad treba, a tekst koji počinje sa = + - @ (ili tab/CR)
 * dobija ' ispred, da ga Excel ne izvrši kao formulu.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return String(value)
  let text = value
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  if (/[";\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`
  return text
}

export function csvLine(cells: ReadonlyArray<string | number | null | undefined>): string {
  return cells.map(csvCell).join(';')
}

export function buildReportCsv(report: MonthlyReport): string {
  const header = [
    'Klijent',
    'Firma',
    'Adresa',
    'Naselje',
    ...report.types.map((type) => `Odvezeno: ${type.name}`),
    'Odvezeno ukupno',
    'Nema otpada',
    'Preskočeno',
    'Otkazano',
  ]

  const lines = [csvLine(header)]
  for (const row of report.rows) {
    const company = row.client.client_type === 'business' ? clientDisplayName(row.client) : null
    lines.push(
      csvLine([
        company ? (clientSecondaryName(row.client) ?? row.client.full_name) : row.client.full_name,
        company,
        row.client.address,
        row.client.settlement,
        ...report.types.map((type) => row.pickedUpByType[type.id] ?? 0),
        row.pickedUp,
        row.noGarbage,
        row.skipped,
        row.cancelled,
      ]),
    )
  }
  lines.push(
    csvLine([
      'Ukupno',
      null,
      null,
      null,
      ...report.types.map((type) => report.totals.pickedUpByType[type.id] ?? 0),
      report.totals.pickedUp,
      report.totals.noGarbage,
      report.totals.skipped,
      report.totals.cancelled,
    ]),
  )

  return BOM + lines.join('\r\n') + '\r\n'
}
