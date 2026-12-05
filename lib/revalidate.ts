import 'server-only'

import { revalidatePath } from 'next/cache'

// Revalidacija posle izmena. revalidatePath u Server Action vraća sveže podatke u
// istom odgovoru; u Route Handler-u označava stranice za sledeće učitavanje.

/** Mapa i Danas (današnja ruta). */
export function revalidateToday() {
  revalidatePath('/')
  revalidatePath('/danas')
}

/** Planiranje: Predstojeće usluge, Kalendar, Istorija i stranica klijenta. */
export function revalidatePlanning(clientId?: string) {
  revalidatePath('/predstojece')
  revalidatePath('/kalendar')
  revalidatePath('/istorija')
  if (clientId) {
    revalidatePath(`/klijenti/${clientId}`)
    revalidatePath(`/klijenti/${clientId}/istorija`)
  }
}
