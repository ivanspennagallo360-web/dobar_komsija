'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { requireUser } from '@/lib/dal'
import { createClient } from '@/lib/supabase/server'

export type ServiceTypeResult = { ok: true } | { ok: false; message: string }

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Unesi naziv.')
  .max(60, 'Naziv može imati najviše 60 znakova.')

const idSchema = z.guid()
const directionSchema = z.enum(['up', 'down'])

function done(): ServiceTypeResult {
  // Tipovi usluga se vide i u formi klijenta i na detaljima.
  revalidatePath('/', 'layout')
  return { ok: true }
}

function failure(code: string | undefined): ServiceTypeResult {
  if (code === '23505') return { ok: false, message: 'Tip usluge sa tim nazivom već postoji.' }
  return { ok: false, message: 'Promena nije uspela. Pokušaj ponovo.' }
}

export async function addServiceTypeAction(name: string): Promise<ServiceTypeResult> {
  await requireUser()
  const parsed = nameSchema.safeParse(name)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { data: last } = await supabase
    .from('service_types')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { error } = await supabase
    .from('service_types')
    .insert({ name: parsed.data, sort_order: (last?.sort_order ?? 0) + 10 })

  if (error) return failure(error.code)
  return done()
}

export async function renameServiceTypeAction(id: string, name: string): Promise<ServiceTypeResult> {
  await requireUser()
  const parsed = nameSchema.safeParse(name)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message }
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'Neispravan tip usluge.' }

  const supabase = await createClient()
  const { error } = await supabase.from('service_types').update({ name: parsed.data }).eq('id', id)
  if (error) return failure(error.code)
  return done()
}

/** Tipovi se ne brišu nego sakrivaju; skriven tip ostaje kod postojećih klijenata. */
export async function setServiceTypeActiveAction(id: string, active: boolean): Promise<ServiceTypeResult> {
  await requireUser()
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'Neispravan tip usluge.' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('service_types')
    .update({ is_active: Boolean(active) })
    .eq('id', id)
  if (error) return failure(error.code)
  return done()
}

/** Pomera tip gore ili dole; baza ponovo numeriše redosled (10, 20, 30…) u jednoj transakciji. */
export async function moveServiceTypeAction(
  id: string,
  direction: 'up' | 'down',
): Promise<ServiceTypeResult> {
  await requireUser()
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'Neispravan tip usluge.' }
  // Server Action je javan POST endpoint: smer se proverava, ne veruje se tipu iz TypeScript-a.
  if (!directionSchema.safeParse(direction).success) return { ok: false, message: 'Neispravan smer.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('move_service_type', { p_id: id, p_direction: direction })
  if (error) {
    console.error('move_service_type:', error)
    if (error.code === 'P0002') return { ok: false, message: 'Tip usluge više ne postoji.' }
    if (error.code === '22023') return { ok: false, message: 'Neispravan smer.' }
    return failure(error.code)
  }
  return done()
}
