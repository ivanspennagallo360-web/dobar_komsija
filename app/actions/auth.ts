'use server'

import { createClient } from '@/lib/supabase/server'

/**
 * Odjava samo na ovom uređaju (scope: 'local'), da radnik ne bude odjavljen i na telefonu.
 * Preusmerenje na /prijava radi LogoutButton punim ponovnim učitavanjem stranice.
 */
export async function logout(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: 'local' })
}
