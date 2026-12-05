import { clearOutbox } from './outbox'
import { clearRouteSnapshot } from './snapshot'
import { resetSync } from './sync'

/**
 * Odjava: briše red izmena i snimak dana sa uređaja i traži od service worker-a da
 * obriše keširane stranice (na njima su podaci klijenata).
 */
export async function clearOfflineData() {
  resetSync()
  clearOutbox()
  clearRouteSnapshot()
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    registration?.active?.postMessage({ type: 'clear-user-data' })
  } catch {
    // Bez service worker-a nema ni keširanih stranica.
  }
}
