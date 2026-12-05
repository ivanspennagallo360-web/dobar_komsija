'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'

export type LoginState = {
  error?: string
  email?: string
}

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
})

/** Samo putanje unutar aplikacije (zaštita od open-redirect napada). */
function safeNextPath(value: FormDataEntryValue | null): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/'
  if (value.startsWith('/\\') || /[\u0000-\u001f]/.test(value)) return '/'
  try {
    const url = new URL(value, 'http://localhost')
    if (url.origin !== 'http://localhost' || url.pathname.startsWith('/prijava')) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/'
  }
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const parsed = loginSchema.safeParse({ email, password: formData.get('password') })
  if (!parsed.success) {
    return { error: 'Unesi email i lozinku.', email }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) {
    const wrongCredentials = error.code === 'invalid_credentials' || error.status === 400
    return {
      error: wrongCredentials
        ? 'Pogrešan email ili lozinka.'
        : 'Prijava trenutno nije moguća. Pokušaj ponovo za koji trenutak.',
      email,
    }
  }

  revalidatePath('/', 'layout')
  redirect(safeNextPath(formData.get('next')))
}
