import type { Tables } from '@/lib/supabase/database.types'

export type ServiceType = Pick<Tables<'service_types'>, 'id' | 'name' | 'sort_order' | 'is_active'>

export type ClientSchedule = Tables<'client_schedules'> & {
  service_type: Pick<Tables<'service_types'>, 'id' | 'name' | 'is_active'>
}

/** Klijent sa rasporedom (najviše jedan) i nazivom tipa usluge: detalji i forma. */
export type ClientDetail = Tables<'clients'> & {
  schedule: ClientSchedule | null
}

/** Odsustvo klijenta (od–do, oba dana uključena). */
export type ClientAbsence = Pick<Tables<'client_absences'>, 'id' | 'start_date' | 'end_date' | 'note'>

/** Raspored onako kako ga prikazuje lista. */
export type ClientListSchedule = Pick<
  Tables<'client_schedules'>,
  'recurrence_type' | 'weekdays' | 'interval_days' | 'anchor_date' | 'is_active'
> & {
  service_type: Pick<Tables<'service_types'>, 'name'>
}

/**
 * Samo ono što lista prikazuje i po čemu pretražuje i filtrira.
 * Napomene, šifre ulaza i koordinate se ne šalju u browser za celu listu.
 */
export type ClientListItem = Pick<
  Tables<'clients'>,
  | 'id'
  | 'client_type'
  | 'full_name'
  | 'company_name'
  | 'address'
  | 'settlement'
  | 'building_type'
  | 'entrance'
  | 'floor'
  | 'apartment_number'
  | 'phone'
  | 'latitude'
  | 'location_accuracy'
  | 'archived_at'
> & {
  schedule: ClientListSchedule | null
  /** Poslednji dan trenutnog odsustva (null = nije odsutan danas). */
  absent_until: string | null
}

/** Klijent za izbor u formi „Zakaži uslugu“ (aktivni, sa podacima za pretragu). */
export type SchedulingClient = Pick<
  Tables<'clients'>,
  'id' | 'client_type' | 'full_name' | 'company_name' | 'address' | 'settlement' | 'phone'
>

/** Samo ono što treba pinu na mapi. */
export type MapClient = Pick<
  Tables<'clients'>,
  'id' | 'client_type' | 'full_name' | 'company_name' | 'address' | 'settlement'
> & {
  latitude: number
  longitude: number
  location_accuracy: NonNullable<Tables<'clients'>['location_accuracy']>
}
