'use server'

import { revalidatePath } from 'next/cache'
import { redirect, RedirectType } from 'next/navigation'
import { z } from 'zod'

import {
  clientFormValuesFromFormData,
  validateClientForm,
  type ClientInput,
  type FieldErrors,
} from '@/lib/clients/schema'
import { requireUser } from '@/lib/dal'
import { geocodeAddress, type GeocodeResult } from '@/lib/geocoding/nominatim'
import type { Json } from '@/lib/supabase/database.types'
import { createClient } from '@/lib/supabase/server'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

// Unete vrednosti se ne vraćaju: forma se šalje bez resetovanja, pa ih browser već ima.
export type ClientFormState =
  | { status: 'idle' }
  | { status: 'error'; message?: string; fieldErrors: FieldErrors }

export type ActionResult = { ok: true } | { ok: false; message: string }

function revalidateClients() {
  revalidatePath('/klijenti', 'layout')
  revalidatePath('/')
  revalidatePath('/danas')
}

/**
 * Klijent dodat, izmenjen ili vraćen iz arhive tokom dana odmah dobija današnji odvoz
 * (ne čeka sledeći cron). Neuspeh ne prekida čuvanje: dan dopuni sledeći prolaz.
 */
async function prepareTodayQuietly(supabase: SupabaseServerClient) {
  const { error } = await supabase.rpc('prepare_today')
  if (error) console.error('prepare_today posle čuvanja klijenta:', error)
}

function scheduleToJson(schedule: ClientInput['schedule']): Json {
  switch (schedule.type) {
    case 'none':
      return null
    case 'weekly':
      return {
        recurrence_type: 'weekly',
        service_type_id: schedule.service_type_id,
        weekdays: schedule.weekdays,
      }
    case 'interval':
      return {
        recurrence_type: 'interval',
        service_type_id: schedule.service_type_id,
        interval_days: schedule.interval_days,
        anchor_date: schedule.anchor_date,
      }
  }
}

function clientToJson(input: ClientInput): Json {
  return {
    id: input.id ?? null,
    client_type: input.client_type,
    full_name: input.full_name,
    company_name: input.company_name,
    address: input.address,
    settlement: input.settlement,
    building_type: input.building_type,
    entrance: input.entrance,
    floor: input.floor,
    apartment_number: input.apartment_number,
    entry_code: input.entry_code,
    phone: input.phone,
    notes: input.notes,
    latitude: input.location?.latitude ?? null,
    longitude: input.location?.longitude ?? null,
    location_accuracy: input.location?.location_accuracy ?? null,
  }
}

function saveErrorMessage(code: string | undefined): string {
  switch (code) {
    case '23503':
    case 'DK001': // save_client: tip usluge je sakriven (a klijent ga već nema) ili ne postoji
      return 'Izabrani tip usluge je sakriven ili više ne postoji. Izaberi drugi.'
    case 'P0002':
      return 'Klijent više ne postoji.'
    case '23514':
      return 'Neki podaci nisu ispravni. Proveri formu.'
    default:
      return 'Čuvanje nije uspelo. Pokušaj ponovo.'
  }
}

/** Dodavanje i izmena klijenta (izmena kad forma ima id), zajedno sa rasporedom. */
export async function saveClientAction(
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  await requireUser()

  const result = validateClientForm(clientFormValuesFromFormData(formData))
  if (!result.ok) {
    return {
      status: 'error',
      message: 'Proveri označena polja.',
      fieldErrors: result.fieldErrors,
    }
  }

  const supabase = await createClient()
  const { data: clientId, error } = await supabase.rpc('save_client', {
    p_client: clientToJson(result.data),
    p_schedule: scheduleToJson(result.data.schedule),
  })

  if (error || !clientId) {
    console.error('save_client:', error)
    return {
      status: 'error',
      message: saveErrorMessage(error?.code),
      fieldErrors: {},
    }
  }

  await prepareTodayQuietly(supabase)
  revalidateClients()
  // replace: dugme Nazad posle čuvanja ne vraća na već poslatu formu.
  redirect(`/klijenti/${clientId}`, RedirectType.replace)
}

const idSchema = z.guid()

/**
 * Arhiviranje: klijent nestaje sa mape i iz aktivnih, a red i istorija ostaju.
 * U istoj transakciji se otkazuju svi njegovi odvozi na čekanju (archive_client).
 */
export async function archiveClientAction(id: string): Promise<ActionResult> {
  await requireUser()
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'Neispravan klijent.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('archive_client', { p_id: id })

  if (error) {
    console.error('archive_client:', error)
    if (error.code === 'P0002') return { ok: false, message: 'Klijent ne postoji.' }
    return { ok: false, message: 'Promena nije uspela. Pokušaj ponovo.' }
  }

  revalidateClients()
  return { ok: true }
}

/** Vraćanje iz arhive. Otkazani odvozi se ne vraćaju; današnji raspored važi od sledeće pripreme dana. */
export async function restoreClientAction(id: string): Promise<ActionResult> {
  await requireUser()
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'Neispravan klijent.' }

  const supabase = await createClient()
  // Menja se samo arhiviran klijent, pa ponovni klik (npr. iz dva taba) ne menja ništa.
  const { data, error } = await supabase
    .from('clients')
    .update({ archived_at: null })
    .eq('id', id)
    .not('archived_at', 'is', null)
    .select('id')

  if (error) {
    console.error('restore:', error)
    return { ok: false, message: 'Promena nije uspela. Pokušaj ponovo.' }
  }

  if (data.length === 0) {
    // Ništa nije promenjeno: klijent je već aktivan ili ne postoji.
    const { data: existing, error: readError } = await supabase
      .from('clients')
      .select('id')
      .eq('id', id)
      .maybeSingle()
    if (readError) return { ok: false, message: 'Promena nije uspela. Pokušaj ponovo.' }
    if (!existing) return { ok: false, message: 'Klijent ne postoji.' }
  } else {
    await prepareTodayQuietly(supabase)
  }

  revalidateClients()
  return { ok: true }
}

/** Geokodiranje za formu; samo za prijavljene, da niko spolja ne troši servis preko nas. */
export async function geocodeAction(address: string, settlement: string): Promise<GeocodeResult> {
  await requireUser()
  if (typeof address !== 'string' || typeof settlement !== 'string') return { status: 'not_found' }
  if (address.length > 200 || settlement.length > 80) return { status: 'not_found' }
  return geocodeAddress(address, settlement)
}
