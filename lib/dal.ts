import 'server-only'

import { cache } from 'react'
import { io } from 'next/cache'
import { redirect } from 'next/navigation'

import { createClient } from '@/lib/supabase/server'

export type CurrentUser = {
  id: string
  email: string | null
}

/**
 * Trenutni korisnik iz Supabase sesije (JWT se proverava preko getClaims).
 * React cache(): najviše jedan poziv po zahtevu.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Supabase posle čitanja kolačića poredi rok tokena sa Date.now(). Bez io() Next
  // prijavljuje „unstable value Date.now() while prerendering“ za prefetch ruta
  // (partialPrefetching). io() isključuje sve posle sebe iz prerender-a; tokom
  // pravog zahteva i u Server Actions odmah prolazi.
  await io()
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()
  const claims = data?.claims

  if (error || !claims?.sub) return null

  return {
    id: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : null,
  }
})

/**
 * Poziva ga svaki upit i svaka Server Action.
 * Proxy nije dovoljan: Server Actions su dostupne i direktnim POST zahtevom.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) redirect('/prijava')
  return user
}
