'use client'

import 'leaflet/dist/leaflet.css'

import L from 'leaflet'
import { useEffect, useRef } from 'react'

import type { Enums } from '@/lib/supabase/database.types'
import { createMap } from './leaflet'
import { clientPinIcon } from './pins'

type MiniMapViewProps = {
  latitude: number
  longitude: number
  accuracy: Enums<'location_accuracy'>
}

/** Mala mapa sa jednim pinom (stranica detalja). */
export default function MiniMapView({ latitude, longitude, accuracy }: MiniMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = createMap(container, {
      center: [latitude, longitude],
      zoom: accuracy === 'approximate' ? 15 : 17,
      scrollWheelZoom: false,
    })
    L.marker([latitude, longitude], { icon: clientPinIcon(accuracy), keyboard: false }).addTo(map)

    return () => {
      map.remove()
    }
  }, [latitude, longitude, accuracy])

  return <div ref={containerRef} className="h-full w-full" />
}
