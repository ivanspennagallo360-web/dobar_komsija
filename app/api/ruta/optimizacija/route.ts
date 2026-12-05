import { revalidatePath } from 'next/cache'

import { getCurrentUser } from '@/lib/dal'
import { NO_STORE_HEADERS, readJsonBody } from '@/lib/http'
import { optimizeInputSchema } from '@/lib/pickups/schema'
import type { OptimizeResult } from '@/lib/pickups/types'
import { optimizeTodayRoute } from '@/lib/route/optimize-today'

// Optimizacija današnje rute. Route Handler, a ne Server Action: Server Actions se
// šalju jedna po jedna, pa bi čekanje na OSRM (do nekoliko sekundi) zadržalo
// „Odvezeno“ iza sebe. Posle primenjenog redosleda klijent poziva router.refresh().
//
// Odgovor je uvek OptimizeResult (JSON), i kad nešto ne uspe.

function reply(result: OptimizeResult, status = 200) {
  return Response.json(result, { status, headers: NO_STORE_HEADERS })
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return reply({ ok: false, message: 'Prijava je istekla. Osveži stranicu i prijavi se ponovo.' }, 401)

  const body = await readJsonBody(request)
  const parsed = body.ok ? optimizeInputSchema.safeParse(body.value) : null
  if (!body.ok || !parsed?.success) {
    return reply({ ok: false, message: 'Neispravan zahtev za optimizaciju.' }, body.ok ? 400 : body.status)
  }

  const result = await optimizeTodayRoute(parsed.data)
  if (result.ok && result.applied) {
    // Iz Route Handler-a ovo samo označava stranice; sveži prikaz donosi router.refresh().
    revalidatePath('/')
    revalidatePath('/danas')
  }
  return reply(result, result.ok ? 200 : 500)
}
