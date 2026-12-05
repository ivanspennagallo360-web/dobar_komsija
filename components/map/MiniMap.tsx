'use client'

import dynamic from 'next/dynamic'

import { MapSkeleton } from './MapSkeleton'

const MiniMapView = dynamic(() => import('./MiniMapView'), {
  ssr: false,
  loading: () => <MapSkeleton />,
})

export { MiniMapView as MiniMap }
