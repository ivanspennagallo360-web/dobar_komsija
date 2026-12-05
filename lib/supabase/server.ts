import 'server-only'

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

import type { Database } from './database.types'
import { getSupabaseEnv } from './env'

/**
 * Supabase klijent za Server Components, Server Actions i Route Handlers.
 * Pravi se nov za svaki zahtev; nikad se ne deli između zahteva.
 */
export async function createClient() {
  const cookieStore = await cookies()
  const { url, key } = getSupabaseEnv()

  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options)
          })
        } catch {
          // Server Components ne mogu da postavljaju kolačiće.
          // Sesiju tada osvežava proxy.ts.
        }
      },
    },
  })
}
