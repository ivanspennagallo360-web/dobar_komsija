import 'server-only'

import { createClient } from '@supabase/supabase-js'

import type { Database } from './database.types'
import { getSupabaseEnv } from './env'

/**
 * Klijent sa tajnim ključem (SUPABASE_SECRET_KEY): zaobilazi RLS i nema sesiju.
 * Koristi se SAMO u lib/push/ (podsetnici koje šalje cron, bez prijavljenog korisnika).
 * `server-only` sprečava da ključ ikad završi u browseru.
 */
export function createAdminClient() {
  const { url } = getSupabaseEnv()
  const key = process.env.SUPABASE_SECRET_KEY
  if (!key) throw new Error('Nedostaje SUPABASE_SECRET_KEY (samo na serveru, za push obaveštenja).')

  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
