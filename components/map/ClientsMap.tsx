'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useCallback } from 'react'

import type { MapClient } from '@/lib/clients/types'
import { MapSkeleton } from './MapSkeleton'

// Leaflet radi samo u browseru.
const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <MapSkeleton />,
})

export function ClientsMap({ clients }: { clients: MapClient[] }) {
  const router = useRouter()
  const openClient = useCallback((href: string) => router.push(href), [router])

  return <MapView clients={clients} onOpenClient={openClient} />
}
