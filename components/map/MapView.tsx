'use client'

import 'leaflet/dist/leaflet.css'

import L from 'leaflet'
import { useEffect, useRef } from 'react'

import { clientDisplayName, clientSecondaryName, formatAddress } from '@/lib/clients/format'
import type { MapClient } from '@/lib/clients/types'
import { KG_CENTER, KG_DEFAULT_ZOOM, KG_MAX_BOUNDS } from '@/lib/geocoding/bounds'
import { createMap, type MapViewState } from './leaflet'
import { clientPinIcon } from './pins'

type MapViewProps = {
  clients: MapClient[]
  /** Klik na „Detalji“ u popup-u: navigacija unutar aplikacije, bez ponovnog učitavanja. */
  onOpenClient: (href: string) => void
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Sadržaj popup-a kao DOM; tekst ide kroz textContent, pa podaci iz baze nikad nisu HTML. */
function popupContent(client: MapClient, onOpenClient: (href: string) => void): HTMLElement {
  const root = element('div', 'flex min-w-44 flex-col gap-1')
  root.append(element('p', 'text-[0.95rem] font-semibold', clientDisplayName(client)))

  const secondary = clientSecondaryName(client)
  if (secondary) root.append(element('p', 'text-xs text-muted', secondary))

  root.append(element('p', '', formatAddress(client)))

  if (client.location_accuracy === 'approximate') {
    root.append(
      element('p', 'text-xs font-medium text-amber-700 dark:text-amber-400', '≈ Približna lokacija'),
    )
  }

  const href = `/klijenti/${client.id}`
  const link = element('a', 'dk-popup-link mt-1', 'Detalji →')
  link.href = href
  link.addEventListener('click', (event) => {
    // Ctrl/Cmd/Shift/srednji klik ostaju kao kod običnog linka (novi tab ili prozor).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onOpenClient(href)
  })
  root.append(link)

  return root
}

/** Mapa Kragujevca sa pinovima aktivnih klijenata. */
export default function MapView({ clients, onOpenClient }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  // Centar i zoom se pamte kad se stranica sakrije, pa se mapa vraća gde je bila.
  const viewRef = useRef<MapViewState>({ center: KG_CENTER, zoom: KG_DEFAULT_ZOOM })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = createMap(container, {
      ...viewRef.current,
      minZoom: 10,
      maxBounds: KG_MAX_BOUNDS,
      maxBoundsViscosity: 0.8,
    })
    mapRef.current = map

    return () => {
      viewRef.current = { center: map.getCenter(), zoom: map.getZoom() }
      mapRef.current = null
      map.remove()
    }
  }, [])

  // Pinovi; ovaj efekat se pokreće posle gornjeg, pa mapa već postoji.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const markers = L.layerGroup(
      clients.map((client) => {
        const name = clientDisplayName(client)
        return L.marker([client.latitude, client.longitude], {
          icon: clientPinIcon(client.location_accuracy),
          title: name,
          alt: name,
        }).bindPopup(() => popupContent(client, onOpenClient))
      }),
    ).addTo(map)

    return () => {
      markers.remove()
    }
  }, [clients, onOpenClient])

  return <div ref={containerRef} className="h-full w-full" />
}
