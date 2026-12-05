import type { NextRequest } from 'next/server'

import { getCurrentUser } from '@/lib/dal'
import { addMonthsIso, isIsoMonth, todayInBelgrade } from '@/lib/dates'
import { buildReportCsv } from '@/lib/history/csv'
import { getMonthlyReport } from '@/lib/history/queries'
import { NO_STORE_HEADERS } from '@/lib/http'

// Mesečni izveštaj kao CSV za Excel: GET /api/izvestaj?mesec=YYYY-MM
// (podrazumevano prošli mesec).

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return new Response('Prijava je obavezna.', { status: 401, headers: NO_STORE_HEADERS })

  const requested = request.nextUrl.searchParams.get('mesec')
  const month = isIsoMonth(requested) ? requested : addMonthsIso(todayInBelgrade(), -1).slice(0, 7)

  const report = await getMonthlyReport(month)
  return new Response(buildReportCsv(report), {
    headers: {
      ...NO_STORE_HEADERS,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="izvestaj-${month}.csv"`,
    },
  })
}
