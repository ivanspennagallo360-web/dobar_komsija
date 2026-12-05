import type { NextRequest } from 'next/server'

import { updateSession } from '@/lib/supabase/proxy'

export async function proxy(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: [
    // Sve osim statičkih fajlova, optimizacije slika, favicon-a, slika, PWA fajlova
    // (service worker, manifest, ikonice i stranica bez interneta moraju da rade i bez
    // prijave) i cron poziva za podsetnike (ima svoju proveru tajnog ključa).
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|offline|api/push/podsetnici|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
