import { z } from 'zod'

import { formatDateSr, MIN_ANCHOR_DATE, maxAnchorDate } from '@/lib/dates'
import { isWithinServiceArea } from '@/lib/geocoding/bounds'
import { formatPhone, normalizePhone } from './format'
import type { ClientDetail } from './types'

// Jedna šema za formu (pre slanja) i za server (Server Action), sa porukama na srpskom.

// ---------------------------------------------------------------------------
// Vrednosti forme: sve kao stringovi, onako kako dolaze iz FormData
// ---------------------------------------------------------------------------

export type ScheduleType = 'none' | 'weekly' | 'interval'

export type ClientFormValues = {
  id: string
  client_type: string
  full_name: string
  company_name: string
  address: string
  settlement: string
  building_type: string
  entrance: string
  floor: string
  apartment_number: string
  entry_code: string
  phone: string
  notes: string
  latitude: string
  longitude: string
  location_accuracy: string
  schedule_type: string
  weekdays: string[]
  interval_days: string
  anchor_date: string
  service_type_id: string
}

const TEXT_FIELDS = [
  'id', 'client_type', 'full_name', 'company_name', 'address', 'settlement', 'building_type',
  'entrance', 'floor', 'apartment_number', 'entry_code', 'phone', 'notes', 'latitude',
  'longitude', 'location_accuracy', 'schedule_type', 'interval_days', 'anchor_date',
  'service_type_id',
] as const satisfies ReadonlyArray<Exclude<keyof ClientFormValues, 'weekdays'>>

export function clientFormValuesFromFormData(formData: FormData): ClientFormValues {
  const read = (name: string) => {
    const value = formData.get(name)
    return typeof value === 'string' ? value : ''
  }
  const values = Object.fromEntries(TEXT_FIELDS.map((name) => [name, read(name)])) as Omit<
    ClientFormValues,
    'weekdays'
  >
  const weekdays = formData.getAll('weekdays').filter((v): v is string => typeof v === 'string')
  return { ...values, weekdays }
}

export function emptyClientFormValues(defaults: Partial<ClientFormValues> = {}): ClientFormValues {
  return {
    id: '',
    client_type: 'household',
    full_name: '',
    company_name: '',
    address: '',
    settlement: 'Kragujevac',
    building_type: 'house',
    entrance: '',
    floor: '',
    apartment_number: '',
    entry_code: '',
    phone: '',
    notes: '',
    latitude: '',
    longitude: '',
    location_accuracy: '',
    schedule_type: 'none',
    weekdays: [],
    interval_days: '',
    anchor_date: '',
    service_type_id: '',
    ...defaults,
  }
}

export function clientToFormValues(client: ClientDetail): ClientFormValues {
  const schedule = client.schedule
  return {
    id: client.id,
    client_type: client.client_type,
    full_name: client.full_name,
    company_name: client.company_name ?? '',
    address: client.address,
    settlement: client.settlement,
    building_type: client.building_type,
    entrance: client.entrance ?? '',
    floor: client.floor ?? '',
    apartment_number: client.apartment_number ?? '',
    entry_code: client.entry_code ?? '',
    phone: formatPhone(client.phone),
    notes: client.notes ?? '',
    latitude: client.latitude?.toString() ?? '',
    longitude: client.longitude?.toString() ?? '',
    location_accuracy: client.location_accuracy ?? '',
    schedule_type: schedule ? schedule.recurrence_type : 'none',
    weekdays: (schedule?.weekdays ?? []).map(String),
    interval_days: schedule?.interval_days?.toString() ?? '',
    anchor_date: schedule?.anchor_date ?? '',
    service_type_id: schedule?.service_type_id ?? '',
  }
}

// ---------------------------------------------------------------------------
// Šema
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max, `Najviše ${max} znakova.`)
const optionalText = (max: number) => text(max).transform((value) => (value === '' ? null : value))
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value)
const serviceTypeId = z.guid('Izaberi tip usluge.')

export const scheduleSchema = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('none') }),
    z.object({
      type: z.literal('weekly'),
      weekdays: z
        .array(z.coerce.number().int().min(1).max(7))
        .min(1, 'Izaberi bar jedan dan.')
        .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
      service_type_id: serviceTypeId,
    }),
    z.object({
      type: z.literal('interval'),
      interval_days: z.preprocess(
        emptyToUndefined,
        z.coerce
          .number({ error: 'Unesi broj dana.' })
          .int('Unesi ceo broj dana.')
          .min(2, 'Najmanje 2 dana.')
          .max(60, 'Najviše 60 dana.'),
      ),
      anchor_date: z.iso
        .date('Izaberi datum prvog odvoza.')
        .refine((date) => date >= MIN_ANCHOR_DATE && date <= maxAnchorDate(), {
          error: () =>
            `Datum mora biti između ${formatDateSr(MIN_ANCHOR_DATE)} i ${formatDateSr(maxAnchorDate())}`,
        }),
      service_type_id: serviceTypeId,
    }),
  ],
  { error: 'Izaberi raspored.' },
)

const locationSchema = z
  .object({ latitude: z.string(), longitude: z.string(), location_accuracy: z.string() })
  .transform((value, ctx) => {
    if (value.latitude === '' && value.longitude === '') return null
    const latitude = Number(value.latitude)
    const longitude = Number(value.longitude)
    if (
      value.latitude === '' ||
      value.longitude === '' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      ctx.addIssue({ code: 'custom', message: 'Lokacija nije ispravna. Postavi pin ponovo.' })
      return z.NEVER
    }
    // Isto pravilo kao za liniju rute (/api/ruta): pin mora biti u području mape.
    if (!isWithinServiceArea(latitude, longitude)) {
      ctx.addIssue({ code: 'custom', message: 'Lokacija je van područja Kragujevca. Postavi pin ponovo.' })
      return z.NEVER
    }
    const accuracy = z.enum(['exact', 'approximate', 'manual']).safeParse(value.location_accuracy)
    return {
      latitude,
      longitude,
      location_accuracy: accuracy.success ? accuracy.data : ('manual' as const),
    }
  })

export const phoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === '') return null
    const normalized = normalizePhone(value)
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Unesi ispravan broj, npr. 063 123 4567 ili 034 123 456.',
      })
      return z.NEVER
    }
    return normalized
  })

export const clientSchema = z.object({
  id: z.union([z.literal(''), z.guid()]).transform((value) => value || undefined),
  client_type: z.enum(['household', 'business'], 'Izaberi tip klijenta.'),
  full_name: text(120),
  company_name: optionalText(120),
  address: text(200).min(1, 'Unesi ulicu i broj.'),
  settlement: text(80).min(1, 'Unesi naselje.'),
  building_type: z.enum(['house', 'apartment_building'], 'Izaberi tip objekta.'),
  entrance: optionalText(20),
  floor: optionalText(20),
  apartment_number: optionalText(20),
  entry_code: optionalText(60),
  phone: phoneSchema,
  notes: optionalText(2000),
  location: locationSchema,
  schedule: scheduleSchema,
})

export type ClientInput = z.output<typeof clientSchema>
export type ScheduleInput = ClientInput['schedule']
export type FieldErrors = Partial<Record<string, string>>

/** Ključevi grešaka: 'full_name', 'location', 'schedule.weekdays'… */
export function validateClientForm(
  values: ClientFormValues,
): { ok: true; data: ClientInput } | { ok: false; fieldErrors: FieldErrors } {
  const result = clientSchema.safeParse({
    ...values,
    location: {
      latitude: values.latitude,
      longitude: values.longitude,
      location_accuracy: values.location_accuracy,
    },
    schedule: {
      type: values.schedule_type,
      weekdays: values.weekdays,
      interval_days: values.interval_days,
      anchor_date: values.anchor_date,
      service_type_id: values.service_type_id,
    },
  })

  const fieldErrors: FieldErrors = {}
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || 'form'
      fieldErrors[key] ??= issue.message
    }
  }

  // Uslovna pravila: ime je obavezno uvek, naziv firme samo za firmu.
  const isBusiness = values.client_type === 'business'
  if (values.full_name.trim() === '') {
    fieldErrors.full_name ??= isBusiness ? 'Unesi ime kontakt osobe.' : 'Unesi ime i prezime.'
  }
  if (isBusiness && values.company_name.trim() === '') {
    fieldErrors.company_name ??= 'Unesi naziv firme.'
  }

  if (!result.success || Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors }
  }

  const data = result.data
  return {
    ok: true,
    data: {
      ...data,
      company_name: data.client_type === 'business' ? data.company_name : null,
      // Ulaz, sprat i stan postoje samo za zgradu.
      entrance: data.building_type === 'house' ? null : data.entrance,
      floor: data.building_type === 'house' ? null : data.floor,
      apartment_number: data.building_type === 'house' ? null : data.apartment_number,
    },
  }
}
