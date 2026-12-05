import type { Enums, Tables } from '@/lib/supabase/database.types'

export type ActionResult = { ok: true } | { ok: false; message: string }

export type PickupStatus = Enums<'pickup_status'>
/** Status koji se prikazuje ('merged' se ne prikazuje i ne bira). */
export type VisibleStatus = Exclude<PickupStatus, 'merged'>
/** Završen status (sve osim „Na čekanju“). */
export type FinalStatus = Exclude<VisibleStatus, 'pending'>
export type SkipReason = Enums<'skip_reason'>

export type StartSource = 'gps' | 'last_known' | 'default'
export type RoutingSource = 'osrm' | 'straight_line'

/**
 * Odgovor optimizacije (POST /api/ruta/optimizacija). applied: false kad auto ne sme
 * da pregazi ručni redosled. routing: null kad su bile 0–1 stanice sa lokacijom, pa
 * nije bilo šta da se računa.
 */
export type OptimizeResult =
  | { ok: true; applied: boolean; routing: RoutingSource | null }
  | { ok: false; message: string }

/** Klijent onako kako ga prikazuju panel, lista Danas i marker. */
export type StopClient = Pick<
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
  | 'entry_code'
  | 'phone'
  | 'notes'
  | 'latitude'
  | 'longitude'
  | 'location_accuracy'
>

/** Jedan današnji odvoz (red u pickups). Spojeni odvozi se ne učitavaju. */
export type RoutePickup = Pick<
  Tables<'pickups'>,
  | 'id'
  | 'source'
  | 'planned_date'
  | 'scheduled_date'
  | 'route_position'
  | 'notes'
  | 'skip_reason'
  | 'skip_note'
  | 'cancel_reason'
  | 'completed_at'
  | 'created_at'
> & {
  status: VisibleStatus
  service_type: Pick<Tables<'service_types'>, 'id' | 'name'>
  client: StopClient
}

/**
 * Stanica rute: jedan klijent sa svim današnjim uslugama (npr. redovan i krupni otpad
 * istog dana su jedna stanica, jedan marker i jedan panel).
 */
export type RouteStop = {
  /** Id klijenta: stalan ključ stanice (marker, izbor, lista), i kad se usluge menjaju. */
  id: string
  client: StopClient
  /** Usluge: prvo one na čekanju (redom rute), pa završene. */
  services: RoutePickup[]
  /** Na čekanju dok god ima usluge na čekanju; inače zbirni završni status. */
  status: VisibleStatus
  /** Mesto u ruti: najmanje među uslugama na čekanju. */
  route_position: number | null
  /** Najstariji planirani datum (za „kasni N dana“ i redosled). */
  planned_date: string
  scheduled_date: string
  created_at: string
  /** Poslednje označavanje (lista Urađeno). */
  completed_at: string | null
  /** Razlog iz usluge čiji status je prikazan. */
  skip_reason: RoutePickup['skip_reason']
  skip_note: RoutePickup['skip_note']
  cancel_reason: RoutePickup['cancel_reason']
}

export type RouteDayInfo = {
  /** prepare_today je prošao za ovaj dan. */
  prepared: boolean
  orderedAt: string | null
  optimizedAt: string | null
  startSource: StartSource | null
  routingSource: RoutingSource | null
}

export type TodayRoute = {
  /** 'YYYY-MM-DD' u Beogradu. */
  day: string
  pickups: RoutePickup[]
  routeDay: RouteDayInfo
  /** Vreme kad je server učitao podatke (ISO); noviji od snimka bez interneta pobeđuje. */
  loadedAt: string
}

/** Zakazan jednokratni odvoz na stranici klijenta. */
export type UpcomingOneOff = Pick<Tables<'pickups'>, 'id' | 'scheduled_date' | 'notes'> & {
  service_type: Pick<Tables<'service_types'>, 'id' | 'name'>
}

/** Klijent u listama usluga, Kalendara i Istorije. */
export type ServiceClient = Pick<
  Tables<'clients'>,
  'id' | 'client_type' | 'full_name' | 'company_name' | 'address' | 'settlement'
>

/** Jednokratna usluga na čekanju (Predstojeće usluge). */
export type UpcomingService = Pick<Tables<'pickups'>, 'id' | 'scheduled_date' | 'notes' | 'reminded_at'> & {
  service_type: Pick<Tables<'service_types'>, 'id' | 'name'>
  client: ServiceClient
  /** Klijent je odsutan tog dana. */
  absent: boolean
}

/** Jedan odvoz u istoriji klijenta. */
export type HistoryPickup = Pick<
  Tables<'pickups'>,
  'id' | 'scheduled_date' | 'source' | 'skip_reason' | 'skip_note' | 'cancel_reason' | 'completed_at' | 'notes'
> & {
  status: FinalStatus
  service_type: Pick<Tables<'service_types'>, 'id' | 'name'>
}

export type ClientHistory = {
  totals: {
    picked_up: number
    no_garbage: number
    skipped: number
    cancelled: number
    last_picked_up: string | null
  }
  /** Najnoviji prvi. */
  pickups: HistoryPickup[]
}
