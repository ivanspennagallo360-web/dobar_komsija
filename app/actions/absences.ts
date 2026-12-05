'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { requireUser } from '@/lib/dal'
import { pickupErrorMessage } from '@/lib/pickups/errors'
import type { ActionResult } from '@/lib/pickups/types'
import { revalidatePlanning, revalidateToday } from '@/lib/revalidate'
import { parseAbsenceForm, type AbsenceFieldErrors } from '@/lib/services/schema'
import { createClient } from '@/lib/supabase/server'

// Odsustvo klijenta: redovni odvozi u periodu se otkazuju (baza), jednokratni ostaju.

export type AbsenceFormState =
  | { status: 'idle'; key: number }
  | { status: 'success'; key: number }
  | { status: 'error'; key: number; message: string; fieldErrors: AbsenceFieldErrors }

function revalidateClient(clientId: string) {
  revalidatePlanning(clientId)
  revalidateToday()
  // Oznaka „Odsutan“ na listi klijenata.
  revalidatePath('/klijenti')
}

/** Forma „Dodaj odsustvo“ (useActionState). */
export async function addAbsenceAction(prev: AbsenceFormState, formData: FormData): Promise<AbsenceFormState> {
  await requireUser()
  const parsed = parseAbsenceForm(formData)
  if (!parsed.ok) {
    return {
      status: 'error',
      key: prev.key,
      message: parsed.message ?? 'Proveri označena polja.',
      fieldErrors: parsed.fieldErrors,
    }
  }

  const { client_id, start_date, end_date, note } = parsed.data
  const supabase = await createClient()
  const { error } = await supabase.rpc('add_client_absence', {
    p_client_id: client_id,
    p_start: start_date,
    p_end: end_date,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    console.error('add_client_absence:', error)
    const message = pickupErrorMessage(error.code, 'Odsustvo nije sačuvano. Pokušaj ponovo.')
    return {
      status: 'error',
      key: prev.key,
      message,
      fieldErrors: error.code === 'DK040' || error.code === 'DK041' ? { start_date: message } : {},
    }
  }

  revalidateClient(client_id)
  return { status: 'success', key: prev.key + 1 }
}

/** „Ukloni“ (nije počelo) ili „Završi danas“ (traje). */
export async function endAbsenceAction(id: string, clientId: string): Promise<ActionResult> {
  await requireUser()
  if (!z.guid().safeParse(id).success || !z.guid().safeParse(clientId).success) {
    return { ok: false, message: 'Neispravno odsustvo.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('end_client_absence', { p_id: id })
  if (error) {
    console.error('end_client_absence:', error)
    const message = error.code === 'P0002' ? 'Odsustvo više ne postoji. Osveži stranicu.' : undefined
    return { ok: false, message: message ?? pickupErrorMessage(error.code, 'Promena nije uspela. Pokušaj ponovo.') }
  }

  revalidateClient(clientId)
  return { ok: true }
}
