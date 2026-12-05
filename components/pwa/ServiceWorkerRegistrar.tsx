'use client'

import { useEffect } from 'react'

// Sporedni efekat: hvata `beforeinstallprompt` od prvog učitavanja (dugme u Podešavanjima).
import '@/lib/pwa/install'

/**
 * Registruje service worker (public/sw.js), samo u produkciji: u dev režimu bi keš
 * stranica i statičkih fajlova smetao izmenama koda.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((error: unknown) => console.error('Service worker nije registrovan:', error))
  }, [])
  return null
}
