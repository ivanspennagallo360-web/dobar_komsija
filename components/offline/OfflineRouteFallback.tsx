'use client'

import { useOffline } from 'next/offline'
import { useSyncExternalStore, type ReactNode } from 'react'

import { DanasScreen } from '@/components/route/DanasScreen'
import { RouteScreen } from '@/components/route/RouteScreen'
import { getRouteSnapshot, getServerRouteSnapshot, subscribeToRouteSnapshot } from '@/lib/offline/snapshot'

/**
 * Fallback za <Suspense> na mapi i ekranu Danas. Kad nema interneta, a na uređaju
 * postoji snimak dana, prikazuje ekran iz snimka (označavanje radi i ide u red izmena).
 * Inače prikazuje uobičajeni skeleton (children).
 */
export function OfflineRouteFallback({ screen, children }: { screen: 'mapa' | 'danas'; children: ReactNode }) {
  const offline = useOffline()
  const snapshot = useSyncExternalStore(subscribeToRouteSnapshot, getRouteSnapshot, getServerRouteSnapshot)

  if (!offline || !snapshot) return children
  if (screen === 'danas') return <DanasScreen route={snapshot.route} fromSnapshot />
  return (
    <RouteScreen
      route={snapshot.route}
      otherClients={snapshot.otherClients}
      hasClients={snapshot.hasClients}
      fromSnapshot
    />
  )
}
