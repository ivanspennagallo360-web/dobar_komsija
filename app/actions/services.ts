'use server'

import { after } from 'next/server'
import { z } from 'zod'

import { requireUser } from '@/lib/dal'
import { addDaysIso, belgradeHour, todayInBelgrade } from '@/lib/dates'
import { isWithinServiceArea } from '@/lib/geocoding/bounds'
import { geocodeAddress } from '@/lib/geocoding/nominatim'
import { pickupErrorMessage } from '@/lib/pickups/errors'
import type { ActionResult } from '@/lib/pickups/types'
import { REMINDER_HOUR, sendDueReminders } from '@/lib/push/send'
import { revalidatePlanning, revalidateToday } from '@/lib/revalidate'
import { parseScheduleServiceForm, serviceDateSchema, type ServiceFieldErrors } from '@/lib/services/schema'
import { createClient } from '@/lib/supabase/server'

// Usluge (jednokratni odvozi) i budući termini po rasporedu.
// Svaka akcija: requireUser → zod → RPC → revalidacija → rezultat sa porukom.

const idSchema = z.guid()

/** Usluga za sutra zakazana (ili pomerena) posle 18 h: podsetnik ide odmah, posle odgovora. */
function remindIfTomorrow(date: string) {
  if (date !== addDaysIso(todayInBelgrade(), 1) || belgradeHour() < REMINDER_HOUR) return
  after(async () => {
    try {
      await sendDueReminders()
    } catch (error) {
      console.error('Podsetnik posle zakazivanja nije poslat:', error)
    }
  })
}

function revalidateAfterChange(date: string | null, clientId?: string) {
  revalidatePlanning(clientId)
  if (date === null || date === todayInBelgrade()) revalidateToday()
}

export type ScheduleServiceState =
  | { status: 'idle'; key: number }
  | {
      status: 'success'
      key: number
      clientId: string
      date: string
      /** Za novog klijenta: kako je nađena lokacija. */
      newClient: { location: 'exact' | 'approximate' | 'none' } | null
    }
  | { status: 'error'; key: number; message: string; fieldErrors: ServiceFieldErrors }

/**
 * Forma „Zakaži uslugu“ (useActionState): postojeći klijent ili novi (ime, adresa,
 * naselje, telefon). Adresa novog klijenta se geokodira pre čuvanja; ako nije nađena,
 * klijent se čuva bez lokacije. key se menja posle uspeha, pa se forma prazni.
 */
export async function scheduleServiceAction(
  prev: ScheduleServiceState,
  formData: FormData,
): Promise<ScheduleServiceState> {
  await requireUser()
  const parsed = parseScheduleServiceForm(formData)
  if (!parsed.ok) {
    return { status: 'error', key: prev.key, message: 'Proveri označena polja.', fieldErrors: parsed.fieldErrors }
  }

  const input = parsed.data
  const supabase = await createClient()
  let clientId: string
  let newClient: { location: 'exact' | 'approximate' | 'none' } | null = null

  if (input.mode === 'existing') {
    const { error } = await supabase.rpc('schedule_one_off', {
      p_client_id: input.client_id,
      p_date: input.date,
      p_service_type_id: input.service_type_id,
      ...(input.notes ? { p_notes: input.notes } : {}),
    })
    if (error) return scheduleError(prev.key, error.code)
    clientId = input.client_id
  } else {
    const geocoded = await geocodeAddress(input.client.address, input.client.settlement)
    const located =
      geocoded.status === 'found' && isWithinServiceArea(geocoded.latitude, geocoded.longitude) ? geocoded : null
    newClient = { location: located ? located.accuracy : 'none' }

    const { data, error } = await supabase.rpc('schedule_one_off_new_client', {
      p_client: {
        client_type: input.client.client_type,
        full_name: input.client.full_name,
        company_name: input.client.client_type === 'business' ? input.client.company_name : null,
        address: input.client.address,
        settlement: input.client.settlement,
        building_type: 'house',
        phone: input.client.phone,
        latitude: located?.latitude ?? null,
        longitude: located?.longitude ?? null,
        location_accuracy: located?.accuracy ?? null,
      },
      p_date: input.date,
      p_service_type_id: input.service_type_id,
      ...(input.notes ? { p_notes: input.notes } : {}),
    })
    const result = z.object({ client_id: z.guid() }).safeParse(data)
    if (error || !result.success) return scheduleError(prev.key, error?.code)
    clientId = result.data.client_id
  }

  revalidateAfterChange(input.date, clientId)
  if (newClient) revalidateToday()
  remindIfTomorrow(input.date)
  return { status: 'success', key: prev.key + 1, clientId, date: input.date, newClient }
}

function scheduleError(key: number, code: string | undefined): ScheduleServiceState {
  if (code) console.error('Zakazivanje usluge:', code)
  const message =
    code === '23514'
      ? 'Neki podaci klijenta nisu ispravni. Proveri formu.'
      : pickupErrorMessage(code, 'Zakazivanje nije uspelo. Pokušaj ponovo.')
  const field: keyof ServiceFieldErrors | null =
    code === 'DK020' || code === 'DK022'
      ? 'date'
      : code === 'DK001'
        ? 'service_type_id'
        : code === 'DK021'
          ? 'client_id'
          : null
  return { status: 'error', key, message, fieldErrors: field ? { [field]: message } : {} }
}

/** „Pomeri datum“ za jednokratnu uslugu na čekanju (podsetnik se šalje ponovo). */
export async function rescheduleServiceAction(id: string, date: string, clientId: string): Promise<ActionResult> {
  await requireUser()
  if (!idSchema.safeParse(id).success || !idSchema.safeParse(clientId).success) {
    return { ok: false, message: 'Neispravna usluga.' }
  }
  const parsedDate = serviceDateSchema().safeParse(date)
  if (!parsedDate.success) return { ok: false, message: parsedDate.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.rpc('reschedule_one_off', { p_id: id, p_date: parsedDate.data })
  if (error) {
    console.error('reschedule_one_off:', error)
    return { ok: false, message: pickupErrorMessage(error.code, 'Pomeranje nije uspelo. Pokušaj ponovo.') }
  }
  // Usluga je mogla biti danas ili postati današnja.
  revalidateAfterChange(null, clientId)
  remindIfTomorrow(parsedDate.data)
  return { ok: true }
}

/** Otkazivanje jednokratne usluge na čekanju (ostaje u istoriji kao otkazan termin). */
export async function cancelOneOffAction(id: string, clientId: string): Promise<ActionResult> {
  await requireUser()
  if (!idSchema.safeParse(id).success || !idSchema.safeParse(clientId).success) {
    return { ok: false, message: 'Neispravna usluga.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('cancel_one_off', { p_id: id })
  if (error) {
    console.error('cancel_one_off:', error)
    return { ok: false, message: pickupErrorMessage(error.code, 'Otkazivanje nije uspelo. Pokušaj ponovo.') }
  }
  revalidateAfterChange(null, clientId)
  return { ok: true }
}

/** Otkazivanje budućeg termina po rasporedu (od sutra do godinu dana). */
export async function cancelOccurrenceAction(scheduleId: string, day: string, clientId: string): Promise<ActionResult> {
  await requireUser()
  if (!idSchema.safeParse(scheduleId).success || !idSchema.safeParse(clientId).success || !z.iso.date().safeParse(day).success) {
    return { ok: false, message: 'Neispravan termin.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('cancel_occurrence', { p_schedule_id: scheduleId, p_day: day })
  if (error) {
    console.error('cancel_occurrence:', error)
    return { ok: false, message: pickupErrorMessage(error.code, 'Otkazivanje termina nije uspelo. Pokušaj ponovo.') }
  }
  revalidatePlanning(clientId)
  return { ok: true }
}

/** „Vrati termin“: otkazan budući termin se opet računa iz rasporeda. */
export async function restoreOccurrenceAction(pickupId: string, clientId: string): Promise<ActionResult> {
  await requireUser()
  if (!idSchema.safeParse(pickupId).success || !idSchema.safeParse(clientId).success) {
    return { ok: false, message: 'Neispravan termin.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('restore_occurrence', { p_id: pickupId })
  if (error) {
    console.error('restore_occurrence:', error)
    return { ok: false, message: pickupErrorMessage(error.code, 'Vraćanje termina nije uspelo. Pokušaj ponovo.') }
  }
  revalidatePlanning(clientId)
  return { ok: true }
}
