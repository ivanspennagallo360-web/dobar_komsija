import { getCurrentUser } from '@/lib/dal'
import { todayInBelgrade } from '@/lib/dates'
import { NO_STORE_HEADERS, readJsonBody } from '@/lib/http'
import { syncRequestSchema, type SyncResponse, type SyncResult } from '@/lib/offline/schema'
import { pickupErrorMessage } from '@/lib/pickups/errors'
import { revalidateToday } from '@/lib/revalidate'
import { createClient } from '@/lib/supabase/server'

// Red izmena iz browsera (statusi i redosled). Route Handler, a ne Server Action:
// Server Actions idu jedna po jedna i sa useOffline čekaju vezu, a ovde browser sam
// odlučuje kad šalje i dobija jasan rezultat za svaku izmenu.
//
// Izmene se primenjuju redom. Status ide kroz apply_pickup_status sa vremenom izmene
// (pravilo dana je u bazi). Redosled važi samo za dan kad je napravljen: jučerašnji
// redosled se preskače.

/** Greške koje se ne popravljaju ponovnim slanjem (pravilo ili podatak). */
const PERMANENT = /^(DK\d{3}|P0002|22023|22P02|23514)$/

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })

  const body = await readJsonBody(request)
  if (!body.ok) return Response.json({ error: 'invalid_body' }, { status: body.status, headers: NO_STORE_HEADERS })

  const parsed = syncRequestSchema.safeParse(body.value)
  if (!parsed.success) return Response.json({ error: 'invalid_ops' }, { status: 400, headers: NO_STORE_HEADERS })

  const supabase = await createClient()
  const today = todayInBelgrade()
  const results: SyncResult[] = []
  let changed = false

  for (const op of parsed.data.ops) {
    if (op.kind === 'order' && op.day !== today) {
      results.push({ opId: op.opId, ok: true })
      continue
    }

    const { error } =
      op.kind === 'status'
        ? await supabase.rpc('apply_pickup_status', {
            p_id: op.payload.id,
            p_status: op.payload.status,
            p_marked_at: op.at,
            ...(op.payload.status === 'skipped' && op.payload.skipReason ? { p_skip_reason: op.payload.skipReason } : {}),
            ...(op.payload.status === 'skipped' && op.payload.skipNote ? { p_skip_note: op.payload.skipNote } : {}),
          })
        : await supabase.rpc('set_route_order', { p_ids: op.payload.ids })

    if (!error) {
      changed = true
      results.push({ opId: op.opId, ok: true })
      continue
    }

    console.error(`sinhronizacija (${op.kind}):`, error)
    if (error.code === '42501') {
      // Sesija je istekla usred slanja: ništa od ostatka ne prolazi.
      return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
    }
    const permanent = Boolean(error.code && PERMANENT.test(error.code))
    results.push({
      opId: op.opId,
      ok: false,
      retry: !permanent,
      code: error.code,
      message: pickupErrorMessage(
        error.code,
        op.kind === 'order' ? 'Redosled nije sačuvan.' : 'Promena statusa nije sačuvana.',
      ),
    })
  }

  if (changed) revalidateToday()
  const response: SyncResponse = { results, serverTime: new Date().toISOString() }
  return Response.json(response, { headers: NO_STORE_HEADERS })
}
