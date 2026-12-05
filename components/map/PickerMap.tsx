'use client'

import 'leaflet/dist/leaflet.css'

import L from 'leaflet'
import { useEffect, useEffectEvent, useRef } from 'react'

import { KG_CENTER, KG_MAX_BOUNDS } from '@/lib/geocoding/bounds'
import type { Enums } from '@/lib/supabase/database.types'
import { createMap, type MapViewState } from './leaflet'
import { clientPinIcon } from './pins'

export type PickerMapProps = {
  location: { latitude: number; longitude: number; accuracy: Enums<'location_accuracy'> } | null
  /** Menja se kad pin treba centrirati (npr. posle pronađene adrese). */
  focusKey: number
  onPick: (latitude: number, longitude: number) => void
}

/** Mapa u formi: klik postavlja pin, a pin može da se prevuče. */
export default function PickerMap({ location, focusKey, onPick }: PickerMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const lastFocusKeyRef = useRef(focusKey)

  const pick = useEffectEvent((latitude: number, longitude: number) => onPick(latitude, longitude))
  // Mapa se (ponovo) pravi oko trenutnog pina, ne oko pina sa prvog prikaza.
  const startView = useEffectEvent(
    (): MapViewState =>
      location ? { center: [location.latitude, location.longitude], zoom: 16 } : { center: KG_CENTER, zoom: 12 },
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = createMap(container, {
      ...startView(),
      minZoom: 10,
      maxBounds: KG_MAX_BOUNDS,
      maxBoundsViscosity: 0.8,
      scrollWheelZoom: false,
    })
    map.on('click', (event: L.LeafletMouseEvent) => pick(event.latlng.lat, event.latlng.lng))
    mapRef.current = map

    return () => {
      mapRef.current = null
      markerRef.current = null
      map.remove()
    }
  }, [])

  // Pin prati izabranu lokaciju; ovaj efekat se pokreće posle gornjeg, pa mapa već postoji.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!location) {
      markerRef.current?.remove()
      markerRef.current = null
      return
    }

    const position: L.LatLngTuple = [location.latitude, location.longitude]
    const icon = clientPinIcon(location.accuracy)
    const existing = markerRef.current
    if (existing) {
      existing.setLatLng(position)
      if (existing.options.icon !== icon) existing.setIcon(icon)
      return
    }

    const marker = L.marker(position, {
      icon,
      draggable: true,
      autoPan: true,
      title: 'Prevuci pin na tačno mesto',
    })
    marker.on('dragend', () => {
      const { lat, lng } = marker.getLatLng()
      pick(lat, lng)
    })
    marker.addTo(map)
    markerRef.current = marker
  }, [location])

  // Posle pronađene adrese mapa doleti do pina.
  useEffect(() => {
    if (lastFocusKeyRef.current === focusKey) return
    lastFocusKeyRef.current = focusKey
    const map = mapRef.current
    if (map && location) {
      map.flyTo([location.latitude, location.longitude], Math.max(map.getZoom(), 16), { duration: 0.6 })
    }
  }, [focusKey, location])

  return <div ref={containerRef} className="h-full w-full cursor-crosshair" />
}
