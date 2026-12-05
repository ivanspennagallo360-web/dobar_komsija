import type { Enums } from '@/lib/supabase/database.types'

// Srpski nazivi za kodove iz baze.

export const CLIENT_TYPE_LABELS: Record<Enums<'client_type'>, string> = {
  household: 'Domaćinstvo',
  business: 'Firma',
}

export const BUILDING_TYPE_LABELS: Record<Enums<'building_type'>, string> = {
  house: 'Kuća',
  apartment_building: 'Zgrada',
}

export const LOCATION_ACCURACY_LABELS: Record<Enums<'location_accuracy'>, string> = {
  exact: 'Tačna lokacija',
  approximate: 'Približna lokacija',
  manual: 'Ručno postavljen pin',
}

export const RECURRENCE_TYPE_LABELS: Record<Enums<'recurrence_type'>, string> = {
  weekly: 'Nedeljno',
  interval: 'Na svakih N dana',
}

export const PICKUP_STATUS_LABELS: Record<Enums<'pickup_status'>, string> = {
  pending: 'Na čekanju',
  picked_up: 'Odvezeno',
  skipped: 'Preskočeno',
  no_garbage: 'Nema otpada',
  cancelled: 'Otkazao klijent',
  merged: 'Spojeno',
}

/** Ko je otkazao odvoz (status 'cancelled'); razlikuje se u Istoriji. */
export const CANCEL_REASON_LABELS: Record<Enums<'cancel_reason'>, string> = {
  client: 'Otkazao klijent',
  one_off: 'Otkazan termin',
  archived: 'Klijent arhiviran',
  absence: 'Klijent odsutan',
}

/** Status za prikaz: „Otkazano“ se deli po razlogu (otkazao klijent / klijent odsutan…). */
export function pickupStatusLabel(
  status: Enums<'pickup_status'>,
  cancelReason?: Enums<'cancel_reason'> | null,
): string {
  if (status === 'cancelled' && cancelReason) return CANCEL_REASON_LABELS[cancelReason]
  return PICKUP_STATUS_LABELS[status]
}

/** Kategorije u Istoriji (statistika i izveštaj). */
export const STAT_LABELS = {
  picked_up: 'Odvezeno',
  no_garbage: 'Nema otpada',
  skipped: 'Preskočeno',
  cancelled_client: 'Otkazao klijent',
  absent: 'Klijent odsutan',
} as const

export type StatPeriod = 'dan' | 'nedelja' | 'mesec'

export const STAT_PERIOD_LABELS: Record<StatPeriod, { tab: string; current: string; previous: string }> = {
  dan: { tab: 'Dan', current: 'Danas', previous: 'Juče' },
  nedelja: { tab: 'Nedelja', current: 'Ove nedelje', previous: 'Prošle nedelje' },
  mesec: { tab: 'Mesec', current: 'Ovog meseca', previous: 'Prošlog meseca' },
}

export const SKIP_REASON_LABELS: Record<Enums<'skip_reason'>, string> = {
  gate_locked: 'Kapija zaključana',
  nobody_home: 'Nema nikoga kod kuće',
  no_access: 'Nema pristupa',
  other: 'Drugo',
}

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** ISO dani: 1 = ponedeljak … 7 = nedelja. */
export const WEEKDAYS: ReadonlyArray<{
  value: Weekday
  short: string
  name: string
  /** Genitiv, za „svakog ponedeljka“ / „svake srede“. */
  genitive: string
  feminine: boolean
}> = [
  { value: 1, short: 'Pon', name: 'Ponedeljak', genitive: 'ponedeljka', feminine: false },
  { value: 2, short: 'Uto', name: 'Utorak', genitive: 'utorka', feminine: false },
  { value: 3, short: 'Sre', name: 'Sreda', genitive: 'srede', feminine: true },
  { value: 4, short: 'Čet', name: 'Četvrtak', genitive: 'četvrtka', feminine: false },
  { value: 5, short: 'Pet', name: 'Petak', genitive: 'petka', feminine: false },
  { value: 6, short: 'Sub', name: 'Subota', genitive: 'subote', feminine: true },
  { value: 7, short: 'Ned', name: 'Nedelja', genitive: 'nedelje', feminine: true },
]

/**
 * Srpska množina: [1 klijent, 2 klijenta, 5 klijenata].
 * 1, 21, 31… → one; 2–4, 22–24… → few; ostalo (uključujući 11–14) → many.
 */
export function pluralSr(count: number, forms: readonly [one: string, few: string, many: string]) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

/** „kasni 1 dan“, „kasni 3 dana“, „kasni 5 dana“. */
export function lateLabel(days: number): string {
  return `kasni ${days} ${pluralSr(days, ['dan', 'dana', 'dana'])}`
}

type FinalPickupStatus = Exclude<Enums<'pickup_status'>, 'pending' | 'merged'>

/** Boje statusa (oznake, ikone i markeri): odvezeno zeleno, preskočeno žuto, nema otpada sivo, otkazano crveno. */
export const PICKUP_STATUS_TONES: Record<FinalPickupStatus, { badge: string; dot: string }> = {
  picked_up: {
    badge: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300',
    dot: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950',
  },
  skipped: {
    badge: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
    dot: 'bg-amber-500 text-white dark:bg-amber-400 dark:text-amber-950',
  },
  no_garbage: {
    badge: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-500/15 dark:text-zinc-300',
    dot: 'bg-zinc-400 text-white dark:bg-zinc-500 dark:text-zinc-950',
  },
  cancelled: {
    badge: 'bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300',
    dot: 'bg-red-600 text-white dark:bg-red-500 dark:text-red-950',
  },
}
