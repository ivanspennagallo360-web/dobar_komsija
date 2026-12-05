'use client'

import dynamic from 'next/dynamic'

import { MapSkeleton } from '@/components/map/MapSkeleton'

// Leaflet radi samo u browseru.
export const RouteMapLazy = dynamic(() => import('./RouteMap'), {
  ssr: false,
  loading: () => <MapSkeleton />,
})
