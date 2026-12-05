import { Suspense } from 'react'

import { OfflineRouteFallback } from '@/components/offline/OfflineRouteFallback'
import { RouteScreen, RouteScreenSkeleton } from '@/components/route/RouteScreen'
import { getHomeMapData } from '@/lib/clients/queries'
import { getTodayRoute } from '@/lib/pickups/queries'

/** Početna: današnja ruta na mapi preko celog ekrana, sa panelom trenutne stanice. */
export default function HomePage() {
  return (
    <div className="relative h-full min-h-80">
      <Suspense
        fallback={
          <OfflineRouteFallback screen="mapa">
            <RouteScreenSkeleton />
          </OfflineRouteFallback>
        }
      >
        <HomeRoute />
      </Suspense>
    </div>
  )
}

async function HomeRoute() {
  const [route, mapData] = await Promise.all([getTodayRoute(), getHomeMapData()])

  // „Svi klijenti“: aktivni klijenti sa lokacijom koji danas nemaju odvoz.
  const todayClientIds = new Set(route.pickups.map((pickup) => pickup.client.id))
  const otherClients = mapData.clients.filter((client) => !todayClientIds.has(client.id))

  return (
    <RouteScreen
      route={route}
      otherClients={otherClients}
      hasClients={mapData.clients.length + mapData.withoutLocation > 0}
    />
  )
}
