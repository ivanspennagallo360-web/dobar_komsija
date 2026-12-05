import { unstable_rethrow } from 'next/navigation'

/** Poruka kad Server Action ne stigne do servera (nema interneta, server ne odgovara). */
export const OFFLINE_MESSAGE = 'Nema veze sa serverom. Promena nije sačuvana.'

/**
 * Poziva Server Action iz browsera. Ako zahtev ne uspe (npr. nema signala), vraća
 * `offline` umesto izuzetka, pa ekran može da prikaže poruku. Bez ovoga izuzetak iz
 * startTransition završi u konzoli (prikaz se tiho vrati) ili u error boundary-ju
 * (cela stranica se zameni greškom).
 *
 * Preusmerenje (npr. istekla prijava → /prijava) se ne hvata: Next ga obrađuje sam.
 */
export async function callAction<T>(action: () => Promise<T>, offline: T): Promise<T> {
  try {
    return await action()
  } catch (error) {
    unstable_rethrow(error)
    console.error('Server Action nije uspela:', error)
    return offline
  }
}
