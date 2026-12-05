import { createHash, timingSafeEqual } from 'node:crypto'

import { NO_STORE_HEADERS } from '@/lib/http'
import { sendDueReminders } from '@/lib/push/send'

// Poziva ga pg_cron (preko pg_net) svakih 15 minuta između 16 i 23 h UTC-a, sa
// Authorization: Bearer CRON_SECRET. Da li je u Beogradu prošlo 18 h, proverava
// sendDueReminders. Nije za browser: proxy.ts ovu putanju ne obrađuje.

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || !header?.startsWith('Bearer ')) return false
  // Poređenje u konstantnom vremenu (heš izjednačava dužine).
  const given = createHash('sha256').update(header.slice('Bearer '.length)).digest()
  const expected = createHash('sha256').update(secret).digest()
  return timingSafeEqual(given, expected)
}

export async function POST(request: Request) {
  if (!authorized(request.headers.get('authorization'))) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  try {
    const result = await sendDueReminders()
    return Response.json(result, { headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error('Podsetnici (cron):', error)
    return Response.json({ status: 'failed', sent: 0 }, { status: 500, headers: NO_STORE_HEADERS })
  }
}
