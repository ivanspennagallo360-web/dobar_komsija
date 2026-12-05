import 'server-only'

// Pomoćne funkcije za Route Handlere.

export const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' } as const

/**
 * JSON telo zahteva. Traži Content-Type: application/json: takav zahtev sa druge
 * stranice browser ne šalje bez CORS dozvole, pa je to i zaštita od CSRF-a
 * (Server Actions tu proveru imaju same, Route Handleri nemaju).
 */
export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 415 }> {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json')) return { ok: false, status: 415 }
  try {
    return { ok: true, value: await request.json() }
  } catch {
    return { ok: false, status: 400 }
  }
}
