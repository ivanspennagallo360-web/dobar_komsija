'use server'

import { requireUser } from '@/lib/dal'
import type { ActionResult } from '@/lib/pickups/types'
import { revalidateToday } from '@/lib/revalidate'
import { createClient } from '@/lib/supabase/server'

// Statusi i redosled idu kroz red izmena (lib/offline) i POST /api/sinhronizacija.
// Ovde ostaje samo priprema dana.

/** Priprema današnjeg dana (generisanje, prenos, odsustva, spajanje), za slučaj da cron zakasni. */
export async function prepareTodayAction(): Promise<ActionResult> {
  await requireUser()
  const supabase = await createClient()
  const { error } = await supabase.rpc('prepare_today')
  if (error) {
    console.error('prepare_today:', error)
    return { ok: false, message: 'Današnja ruta nije pripremljena. Proveri internet vezu.' }
  }
  revalidateToday()
  return { ok: true }
}
