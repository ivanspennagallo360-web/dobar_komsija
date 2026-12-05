import 'server-only'

import { z } from 'zod'

import { requireUser } from '@/lib/dal'
import { createClient } from '@/lib/supabase/server'
import { clientDisplayName } from './format'
import { todayInBelgrade } from '@/lib/dates'
import type { ClientAbsence, ClientDetail, ClientListItem, MapClient, SchedulingClient, ServiceType } from './types'

// Svi upiti su dinamički (bez 'use cache'): pozivaju se iza <Suspense>,
// a svaki prvo proverava korisnika.

// Detalji i forma: sve kolone.
const CLIENT_DETAIL_SELECT =
  '*, schedule:client_schedules(*, service_type:service_types(id, name, is_active))' as const

// Lista: samo ono što se prikazuje, pretražuje i filtrira (vidi ClientListItem).
const CLIENT_LIST_SELECT = `
  id, client_type, full_name, company_name, address, settlement,
  building_type, entrance, floor, apartment_number, phone,
  latitude, location_accuracy, archived_at,
  schedule:client_schedules(
    recurrence_type, weekdays, interval_days, anchor_date, is_active,
    service_type:service_types(name)
  )
` as const

const collator = new Intl.Collator('sr-Latn')
const byDisplayName = (a: ClientListItem, b: ClientListItem) =>
  collator.compare(clientDisplayName(a), clientDisplayName(b))

/** Svi klijenti (aktivni i arhivirani) za listu, sa rasporedom, nazivom tipa usluge i odsustvom. */
export async function getClients(): Promise<ClientListItem[]> {
  await requireUser()
  const supabase = await createClient()
  const today = todayInBelgrade()
  const [clientsResult, absencesResult] = await Promise.all([
    supabase.from('clients').select(CLIENT_LIST_SELECT),
    supabase.from('client_absences').select('client_id, end_date').lte('start_date', today).gte('end_date', today),
  ])

  if (clientsResult.error) throw new Error(`Učitavanje klijenata nije uspelo: ${clientsResult.error.message}`)
  if (absencesResult.error) throw new Error(`Učitavanje odsustava nije uspelo: ${absencesResult.error.message}`)

  const absentUntil = new Map(absencesResult.data.map((row) => [row.client_id, row.end_date]))
  return clientsResult.data
    .map((client) => ({ ...client, absent_until: absentUntil.get(client.id) ?? null }))
    .sort(byDisplayName)
}

/** Odsustva klijenta, najnovije prvo. */
export async function getClientAbsences(clientId: string): Promise<ClientAbsence[]> {
  await requireUser()
  if (!z.guid().safeParse(clientId).success) return []

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('client_absences')
    .select('id, start_date, end_date, note')
    .eq('client_id', clientId)
    .order('start_date', { ascending: false })

  if (error) throw new Error(`Učitavanje odsustava nije uspelo: ${error.message}`)
  return data
}

/** Aktivni klijenti za izbor u formi „Zakaži uslugu“, po imenu. */
export async function getSchedulingClients(): Promise<SchedulingClient[]> {
  await requireUser()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('clients')
    .select('id, client_type, full_name, company_name, address, settlement, phone')
    .is('archived_at', null)

  if (error) throw new Error(`Učitavanje klijenata nije uspelo: ${error.message}`)
  return [...data].sort((a, b) => collator.compare(clientDisplayName(a), clientDisplayName(b)))
}

export async function getClient(id: string): Promise<ClientDetail | null> {
  await requireUser()
  if (!z.guid().safeParse(id).success) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('clients')
    .select(CLIENT_DETAIL_SELECT)
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(`Učitavanje klijenta nije uspelo: ${error.message}`)
  return data
}

/**
 * Početna, jednim upitom: aktivni klijenti sa koordinatama (pinovi na mapi)
 * i broj aktivnih klijenata bez lokacije (kartica iznad mape).
 */
export async function getHomeMapData(): Promise<{ clients: MapClient[]; withoutLocation: number }> {
  await requireUser()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('clients')
    .select(
      'id, client_type, full_name, company_name, address, settlement, latitude, longitude, location_accuracy',
    )
    .is('archived_at', null)

  if (error) throw new Error(`Učitavanje mape nije uspelo: ${error.message}`)

  const clients: MapClient[] = []
  let withoutLocation = 0
  for (const client of data) {
    if (client.latitude === null || client.longitude === null) {
      withoutLocation++
      continue
    }
    clients.push({
      ...client,
      latitude: client.latitude,
      longitude: client.longitude,
      location_accuracy: client.location_accuracy ?? 'manual',
    })
  }
  return { clients, withoutLocation }
}

export async function getActiveServiceTypes(): Promise<ServiceType[]> {
  const all = await getServiceTypes()
  return all.filter((type) => type.is_active)
}

/** Svi tipovi usluga, i skriveni (za Podešavanja i za formu klijenta). */
export async function getServiceTypes(): Promise<ServiceType[]> {
  await requireUser()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('service_types')
    .select('id, name, sort_order, is_active')
    .order('sort_order')
    .order('name')

  if (error) throw new Error(`Učitavanje tipova usluga nije uspelo: ${error.message}`)
  return data
}
