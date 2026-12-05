import { getCurrentUser } from '@/lib/dal'
import { isWithinServiceArea } from '@/lib/geocoding/bounds'
import { NO_STORE_HEADERS, readJsonBody } from '@/lib/http'
import { routeLineSchema } from '@/lib/pickups/schema'
import { routeGeometry } from '@/lib/route/osrm'

// Linija rute za mapu. Route Handler, a ne Server Action: Server Actions se šalju
// jedna po jedna, pa bi spor OSRM zadržao „Odvezeno“ iza sebe.
//
// Odgovor: { ok: true, coordinates: [lat, lng][] } ili { ok: false } kad OSRM ne radi
// (klijent tada crta isprekidane prave linije). 401 i 400 klijent prikazuje posebno.
//
// Tačke se proveravaju pravougaonikom mape (isti kao za pin klijenta), ne poligonom
// grada: klijent tik van granice grada ne sme da pokvari liniju cele rute.

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })

  const body = await readJsonBody(request)
  if (!body.ok) return Response.json({ ok: false, error: 'invalid_body' }, { status: body.status, headers: NO_STORE_HEADERS })

  const parsed = routeLineSchema.safeParse(body.value)
  if (!parsed.success || !parsed.data.points.every(([lat, lng]) => isWithinServiceArea(lat, lng))) {
    return Response.json({ ok: false, error: 'invalid_points' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  try {
    const coordinates = await routeGeometry(parsed.data.points)
    return Response.json({ ok: true, coordinates }, { headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error('OSRM linija rute nije dostupna:', error)
    return Response.json({ ok: false }, { headers: NO_STORE_HEADERS })
  }
}
