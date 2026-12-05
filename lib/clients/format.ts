import { normalizeForSearch } from '@/lib/search'
import type { ClientListItem } from './types'

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

/**
 * Srpski broj → '+381…'. Prihvata 06x…, 0xx… (fiksni, npr. 034…), +381… i 00381….
 * Razmaci, crtice, tačke, kose crte i zagrade se uklanjaju.
 * Vraća null ako broj nije ispravan.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s\-().\/]/g, '')
  let national: string

  if (/^\+381\d+$/.test(compact)) national = compact.slice(4)
  else if (/^00381\d+$/.test(compact)) national = compact.slice(5)
  else if (/^0\d+$/.test(compact)) national = compact.slice(1)
  else return null

  // Posle pozivnog broja zemlje: 8–9 cifara (mobilni 6x…, fiksni 11…, 34…), bez vodeće nule.
  if (!/^[1-9]\d{7,8}$/.test(national)) return null
  return `+381${national}`
}

/** '+381631234567' → '0631234567' */
export function phoneToNational(phone: string): string {
  return phone.startsWith('+381') ? `0${phone.slice(4)}` : phone
}

/** '+381631234567' → '063 123 4567'; '+38134123456' → '034 123 456' */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return ''
  const national = phoneToNational(phone)
  if (!/^0\d{8,9}$/.test(national)) return phone
  const prefix = national.slice(0, 3)
  const rest = national.slice(3)
  return `${prefix} ${rest.slice(0, 3)} ${rest.slice(3)}`
}

// ---------------------------------------------------------------------------
// Prikaz klijenta
// ---------------------------------------------------------------------------

type NameFields = Pick<ClientListItem, 'client_type' | 'full_name' | 'company_name'>

/** Firma se prikazuje po nazivu, domaćinstvo po imenu. */
export function clientDisplayName(client: NameFields): string {
  if (client.client_type === 'business' && client.company_name) return client.company_name
  return client.full_name
}

/** Za firmu: kontakt osoba; za domaćinstvo nema podnaslova. */
export function clientSecondaryName(client: NameFields): string | null {
  if (client.client_type === 'business' && client.company_name) return client.full_name
  return null
}

type AddressFields = Pick<
  ClientListItem,
  'address' | 'settlement' | 'building_type' | 'entrance' | 'floor' | 'apartment_number'
>

export function formatAddress(client: Pick<AddressFields, 'address' | 'settlement'>): string {
  return client.settlement ? `${client.address}, ${client.settlement}` : client.address
}

/** „ulaz 2, sprat 3, stan 12“ (samo za zgradu). */
export function formatUnit(client: AddressFields): string | null {
  if (client.building_type !== 'apartment_building') return null
  const parts = [
    client.entrance && `ulaz ${client.entrance}`,
    client.floor && `sprat ${client.floor}`,
    client.apartment_number && `stan ${client.apartment_number}`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : null
}

/** Normalizovan tekst za pretragu po imenu, firmi, adresi i telefonu. */
export function clientSearchText(
  client: Pick<ClientListItem, 'full_name' | 'company_name' | 'address' | 'settlement' | 'phone'>,
): string {
  const phoneNational = client.phone ? phoneToNational(client.phone) : ''
  return normalizeForSearch(
    [
      client.full_name,
      client.company_name,
      client.address,
      client.settlement,
      phoneNational,
      client.phone ? formatPhone(client.phone) : '',
    ]
      .filter(Boolean)
      .join(' '),
  )
}
