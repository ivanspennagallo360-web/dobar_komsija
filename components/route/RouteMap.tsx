'use client'

import 'leaflet/dist/leaflet.css'

import L from 'leaflet'
import { useEffect, useEffectEvent, useRef } from 'react'

import { createMap, type MapViewState } from '@/components/map/leaflet'
import { KG_CENTER, KG_DEFAULT_ZOOM, KG_MAX_BOUNDS } from '@/lib/geocoding/bounds'
import type { VisibleStatus } from '@/lib/pickups/types'
import { stopPinIcon, workerIcon } from './routePins'
import type { RouteLine } from './useRouteGeometry'

export type MapStop = {
  id: string
  latitude: number
  longitude: number
  name: string
  status: VisibleStatus
  number: number | null
  late: boolean
  active: boolean
}

export type MapOtherClient = {
  id: string
  latitude: number
  longitude: number
  name: string
  address: string
}

export type MapWorker = { latitude: number; longitude: number; accuracy: number }

export type MapFocus = {
  token: number
  latitude: number
  longitude: number
  zoom?: number
  kind: 'stop' | 'worker'
}

export type RouteMapProps = {
  stops: MapStop[]
  others: MapOtherClient[]
  line: RouteLine | null
  worker: MapWorker | null
  following: boolean
  /** Visina donjeg panela na telefonu (px): centar se pomera iznad panela. */
  bottomInset: number
  focus: MapFocus | null
  onSelectStop: (id: string) => void
  onOpenClient: (href: string) => void
  /** Ručno pomeranje mape (gasi praćenje). */
  onUserPan: () => void
}

const FOLLOW_MIN_ZOOM = 15

/** Marker stanice i podaci sa kojima je poslednji put iscrtan. */
type StopMarker = { marker: L.Marker; stop: MapStop }

function stopZIndex(stop: MapStop) {
  return stop.active ? 2000 : stop.status === 'pending' ? 1000 : 0
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Popup ostalih klijenata; tekst ide kroz textContent, pa podaci iz baze nikad nisu HTML. */
function otherClientPopup(client: MapOtherClient, onOpenClient: (href: string) => void): HTMLElement {
  const root = element('div', 'flex min-w-44 flex-col gap-1')
  root.append(element('p', 'text-[0.95rem] font-semibold', client.name))
  root.append(element('p', '', client.address))
  root.append(element('p', 'text-xs text-muted', 'Nema odvoz danas'))
  const href = `/klijenti/${client.id}`
  const link = element('a', 'dk-popup-link mt-1', 'Detalji →')
  link.href = href
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onOpenClient(href)
  })
  root.append(link)
  return root
}

/** Mapa rute: stanice, ostali klijenti, linija rute i radnik. */
export default function RouteMap({
  stops,
  others,
  line,
  worker,
  following,
  bottomInset,
  focus,
  onSelectStop,
  onOpenClient,
  onUserPan,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  // Centar i zoom se pamte kad se stranica sakrije, pa se mapa vraća gde je bila.
  const viewRef = useRef<MapViewState | null>(null)
  const workerMarkerRef = useRef<L.Marker | null>(null)
  const accuracyRef = useRef<L.Circle | null>(null)
  const stopMarkersRef = useRef(new Map<string, StopMarker>())
  const lastFollowKeyRef = useRef<string | null>(null)
  const lastFocusTokenRef = useRef(0)

  const selectStop = useEffectEvent((id: string) => onSelectStop(id))
  const openClient = useEffectEvent((href: string) => onOpenClient(href))
  const userPan = useEffectEvent(() => onUserPan())

  /** Tačka koju treba staviti u centar da bi latlng bio u sredini vidljivog dela (iznad panela). */
  const visibleCenter = useEffectEvent((map: L.Map, latitude: number, longitude: number, zoom: number) => {
    if (bottomInset <= 0) return L.latLng(latitude, longitude)
    const point = map.project([latitude, longitude], zoom).add([0, bottomInset / 2])
    return map.unproject(point, zoom)
  })

  const initialView = useEffectEvent((): { view: MapViewState; fit: L.LatLngBounds | null } => {
    if (viewRef.current) return { view: viewRef.current, fit: null }
    if (following && worker) {
      return { view: { center: [worker.latitude, worker.longitude], zoom: FOLLOW_MIN_ZOOM }, fit: null }
    }
    const points = stops.filter((stop) => stop.status === 'pending')
    const fitStops = points.length > 0 ? points : stops
    if (fitStops.length > 0) {
      return {
        view: { center: KG_CENTER, zoom: KG_DEFAULT_ZOOM },
        fit: L.latLngBounds(fitStops.map((stop) => [stop.latitude, stop.longitude] as L.LatLngTuple)),
      }
    }
    return { view: { center: KG_CENTER, zoom: KG_DEFAULT_ZOOM }, fit: null }
  })

  const fitPadding = useEffectEvent(() => ({
    paddingTopLeft: [24, 72] as L.PointTuple,
    paddingBottomRight: [72, bottomInset + 24] as L.PointTuple,
  }))

  // Mapa se pravi i uništava u istom efektu (vidi components/map/leaflet.ts).
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const { view, fit } = initialView()
    const map = createMap(container, {
      ...view,
      zoomControl: false,
      minZoom: 10,
      maxBounds: KG_MAX_BOUNDS,
      maxBoundsViscosity: 0.8,
    })
    map.attributionControl.addAttribution('Ruta: <a href="https://project-osrm.org/">OSRM</a>')
    if (fit) map.fitBounds(fit, { ...fitPadding(), maxZoom: 16, animate: false })
    map.on('dragstart', () => userPan())
    mapRef.current = map
    const stopMarkers = stopMarkersRef.current

    // Mapa prati veličinu kontejnera (meni, panel, okretanje telefona).
    const resizeObserver = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    resizeObserver.observe(container)

    return () => {
      resizeObserver.disconnect()
      viewRef.current = { center: map.getCenter(), zoom: map.getZoom() }
      mapRef.current = null
      workerMarkerRef.current = null
      accuracyRef.current = null
      // Markeri nestaju sa mapom; nova mapa (povratak na stranicu) ih pravi iznova.
      stopMarkers.clear()
      map.remove()
    }
  }, [])

  // Ostali klijenti (prekidač „Svi klijenti“): sive tačke ispod stanica.
  useEffect(() => {
    const map = mapRef.current
    if (!map || others.length === 0) return
    const layer = L.layerGroup(
      others.map((client) =>
        L.circleMarker([client.latitude, client.longitude], {
          radius: 6,
          className: 'dk-other-pin',
          weight: 2,
        }).bindPopup(() => otherClientPopup(client, (href) => openClient(href))),
      ),
    ).addTo(map)
    return () => {
      layer.remove()
    }
  }, [others])

  // Linija rute: puna, ili isprekidana kad je približna.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !line || line.coordinates.length < 2) return
    const layer = L.layerGroup([
      L.polyline(line.coordinates, {
        className: 'dk-route-casing',
        weight: 9,
        interactive: false,
        lineCap: 'round',
        lineJoin: 'round',
      }),
      L.polyline(line.coordinates, {
        className: line.approximate ? 'dk-route-line dk-route-line-approx' : 'dk-route-line',
        weight: 5,
        interactive: false,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: line.approximate ? '1 10' : undefined,
      }),
    ]).addTo(map)
    return () => {
      layer.remove()
    }
  }, [line])

  // Stanice: postojeći marker dobija novu ikonu, položaj i redosled iscrtavanja, umesto
  // da se posle svakog „Odvezeno“ ceo sloj pravi iznova. Ikone su keširane (routePins),
  // pa ista ikona znači isti objekat i setIcon se preskače.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const markers = stopMarkersRef.current
    const current = new Set<string>()

    for (const stop of stops) {
      current.add(stop.id)
      const icon = stopPinIcon(stop)
      const zIndexOffset = stopZIndex(stop)
      const existing = markers.get(stop.id)

      if (!existing) {
        const marker = L.marker([stop.latitude, stop.longitude], {
          icon,
          title: stop.name,
          alt: stop.name,
          riseOnHover: true,
          zIndexOffset,
        })
          .on('click', () => selectStop(stop.id))
          .addTo(map)
        markers.set(stop.id, { marker, stop })
        continue
      }

      const { marker, stop: previous } = existing
      if (previous.latitude !== stop.latitude || previous.longitude !== stop.longitude) {
        marker.setLatLng([stop.latitude, stop.longitude])
      }
      // DivIcon zadržava isti element (menja mu samo sadržaj i klase).
      if (marker.options.icon !== icon) marker.setIcon(icon)
      if (previous.name !== stop.name) {
        // Leaflet upisuje title samo u nov element, pa se postojeći menja direktno.
        marker.options.title = stop.name
        marker.options.alt = stop.name
        marker.getElement()?.setAttribute('title', stop.name)
      }
      if (marker.options.zIndexOffset !== zIndexOffset) marker.setZIndexOffset(zIndexOffset)
      existing.stop = stop
    }

    for (const [id, { marker }] of markers) {
      if (current.has(id)) continue
      marker.remove()
      markers.delete(id)
    }
  }, [stops])

  // Radnik sa krugom preciznosti; marker se pomera, ne pravi se iznova.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!worker) {
      workerMarkerRef.current?.remove()
      accuracyRef.current?.remove()
      workerMarkerRef.current = null
      accuracyRef.current = null
      return
    }
    const position: L.LatLngTuple = [worker.latitude, worker.longitude]
    const radius = Math.min(Math.max(worker.accuracy, 5), 500)
    if (workerMarkerRef.current && accuracyRef.current) {
      workerMarkerRef.current.setLatLng(position)
      accuracyRef.current.setLatLng(position).setRadius(radius)
      return
    }
    accuracyRef.current = L.circle(position, {
      radius,
      className: 'dk-accuracy',
      weight: 1,
      interactive: false,
    }).addTo(map)
    workerMarkerRef.current = L.marker(position, {
      icon: workerIcon(),
      interactive: false,
      keyboard: false,
      zIndexOffset: 3000,
    }).addTo(map)
  }, [worker])

  // „Doleti do…“: stanica (izbor iz liste Danas, „Nazad na trenutnu“) ili radnik („Moja lokacija“).
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focus || focus.token <= lastFocusTokenRef.current) return
    lastFocusTokenRef.current = focus.token
    const zoom = focus.zoom ?? Math.max(map.getZoom(), 16)
    map.flyTo(visibleCenter(map, focus.latitude, focus.longitude, zoom), zoom, { duration: 0.6 })
    if (focus.kind === 'worker') lastFollowKeyRef.current = `${focus.latitude},${focus.longitude}|${bottomInset}`
  }, [focus, bottomInset])

  // Praćenje radnika: centar ide za GPS-om dok ga radnik ne pomeri rukom.
  // Visina panela je deo ključa: kad se panel izmeri ili raširi, radnik ostaje iznad njega.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !following || !worker) return
    const key = `${worker.latitude},${worker.longitude}|${bottomInset}`
    if (lastFollowKeyRef.current === key) return
    const firstFix = lastFollowKeyRef.current === null
    lastFollowKeyRef.current = key
    if (firstFix || map.getZoom() < FOLLOW_MIN_ZOOM - 2) {
      // Bez animacije: kraj animacije zumiranja bi pregazio pomeranje koje stigne odmah
      // posle (npr. kad se izmeri visina panela).
      const zoom = Math.max(map.getZoom(), FOLLOW_MIN_ZOOM)
      map.setView(visibleCenter(map, worker.latitude, worker.longitude, zoom), zoom, { animate: false })
    } else {
      map.panTo(visibleCenter(map, worker.latitude, worker.longitude, map.getZoom()), { animate: true })
    }
  }, [following, worker, bottomInset])

  return <div ref={containerRef} className="dk-route-map h-full w-full" />
}
