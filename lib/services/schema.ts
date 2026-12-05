import { z } from 'zod'

import { phoneSchema } from '@/lib/clients/schema'
import { addDaysIso, addYearsIso, formatDateSr, todayInBelgrade } from '@/lib/dates'
import { PICKUP_NOTE_MAX } from '@/lib/pickups/schema'

// Forme za usluge i odsustva: ista šema u browseru i u Server Action.

export type ServiceFieldErrors = Partial<
  Record<
    'client_id' | 'client_type' | 'full_name' | 'company_name' | 'address' | 'settlement' | 'phone' | 'date' | 'service_type_id' | 'notes',
    string
  >
>

const text = (max: number) => z.string().trim().max(max, `Najviše ${max} znakova.`)

/** Datum od danas do godinu dana unapred (isto kao u bazi). */
export function serviceDateSchema(today = todayInBelgrade()) {
  const max = addYearsIso(today, 1)
  return z.iso
    .date('Izaberi datum.')
    .refine((date) => date >= today && date <= max, {
      error: `Datum mora biti od danas do ${formatDateSr(max)}`,
    })
}

const newClientSchema = z
  .object({
    client_type: z.enum(['household', 'business'], 'Izaberi tip klijenta.'),
    full_name: text(120),
    company_name: text(120),
    address: text(200).min(3, 'Unesi ulicu i broj.'),
    settlement: text(80).min(1, 'Unesi naselje.'),
    phone: phoneSchema,
  })
  .superRefine((value, ctx) => {
    if (value.full_name === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['full_name'],
        message: value.client_type === 'business' ? 'Unesi ime kontakt osobe.' : 'Unesi ime i prezime.',
      })
    }
    if (value.client_type === 'business' && value.company_name === '') {
      ctx.addIssue({ code: 'custom', path: ['company_name'], message: 'Unesi naziv firme.' })
    }
  })

export type NewClientInput = z.output<typeof newClientSchema>

const notesSchema = text(PICKUP_NOTE_MAX).transform((value) => (value === '' ? null : value))

export type ScheduleServiceInput =
  | { mode: 'existing'; client_id: string; date: string; service_type_id: string; notes: string | null }
  | { mode: 'new'; client: NewClientInput; date: string; service_type_id: string; notes: string | null }

function read(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value : ''
}

/** Forma „Zakaži uslugu“: postojeći klijent (client_id) ili novi (mode=new). */
export function parseScheduleServiceForm(
  formData: FormData,
): { ok: true; data: ScheduleServiceInput } | { ok: false; fieldErrors: ServiceFieldErrors } {
  const fieldErrors: ServiceFieldErrors = {}
  const add = (issues: z.core.$ZodIssue[], prefix?: keyof ServiceFieldErrors) => {
    for (const issue of issues) {
      const key = (prefix ?? issue.path[0]) as keyof ServiceFieldErrors
      fieldErrors[key] ??= issue.message
    }
  }

  const date = serviceDateSchema().safeParse(read(formData, 'date'))
  if (!date.success) add(date.error.issues, 'date')
  const serviceType = z.guid('Izaberi tip usluge.').safeParse(read(formData, 'service_type_id'))
  if (!serviceType.success) add(serviceType.error.issues, 'service_type_id')
  const notes = notesSchema.safeParse(read(formData, 'notes'))
  if (!notes.success) add(notes.error.issues, 'notes')

  if (read(formData, 'mode') === 'new') {
    const client = newClientSchema.safeParse({
      client_type: read(formData, 'client_type') || 'household',
      full_name: read(formData, 'full_name'),
      company_name: read(formData, 'company_name'),
      address: read(formData, 'address'),
      settlement: read(formData, 'settlement'),
      phone: read(formData, 'phone'),
    })
    if (!client.success) add(client.error.issues)
    if (!client.success || !date.success || !serviceType.success || !notes.success) return { ok: false, fieldErrors }
    return {
      ok: true,
      data: { mode: 'new', client: client.data, date: date.data, service_type_id: serviceType.data, notes: notes.data },
    }
  }

  const clientId = z.guid('Izaberi klijenta.').safeParse(read(formData, 'client_id'))
  if (!clientId.success) add(clientId.error.issues, 'client_id')
  if (!clientId.success || !date.success || !serviceType.success || !notes.success) return { ok: false, fieldErrors }
  return {
    ok: true,
    data: {
      mode: 'existing',
      client_id: clientId.data,
      date: date.data,
      service_type_id: serviceType.data,
      notes: notes.data,
    },
  }
}

export const ABSENCE_NOTE_MAX = 500

export type AbsenceFieldErrors = Partial<Record<'start_date' | 'end_date' | 'note', string>>

/** Forma „Dodaj odsustvo“: od danas, najduže 366 dana. */
export function parseAbsenceForm(
  formData: FormData,
): { ok: true; data: { client_id: string; start_date: string; end_date: string; note: string | null } } | { ok: false; fieldErrors: AbsenceFieldErrors; message?: string } {
  const today = todayInBelgrade()
  const maxStart = addYearsIso(today, 1)
  const fieldErrors: AbsenceFieldErrors = {}

  const clientId = z.guid().safeParse(read(formData, 'client_id'))
  if (!clientId.success) return { ok: false, fieldErrors, message: 'Neispravan klijent.' }

  const start = z.iso.date('Izaberi datum.').safeParse(read(formData, 'start_date'))
  const end = z.iso.date('Izaberi datum.').safeParse(read(formData, 'end_date'))
  const note = text(ABSENCE_NOTE_MAX).safeParse(read(formData, 'note'))

  if (!start.success) fieldErrors.start_date = start.error.issues[0].message
  else if (start.data < today) fieldErrors.start_date = 'Odsustvo počinje od danas.'
  else if (start.data > maxStart) fieldErrors.start_date = `Najkasnije ${formatDateSr(maxStart)}`

  if (!end.success) fieldErrors.end_date = end.error.issues[0].message
  else if (start.success && end.data < start.data) fieldErrors.end_date = 'Kraj ne može biti pre početka.'
  else if (start.success && end.data > addDaysIso(start.data, 365)) fieldErrors.end_date = 'Odsustvo traje najviše godinu dana.'

  if (!note.success) fieldErrors.note = note.error.issues[0].message

  if (!start.success || !end.success || !note.success || Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors }
  }
  return {
    ok: true,
    data: { client_id: clientId.data, start_date: start.data, end_date: end.data, note: note.data || null },
  }
}
