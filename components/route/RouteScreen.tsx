'use client'

import { useRouter } from 'next/navigation'
import { useOffline } from 'next/offline'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'

import { Icon, Spinner, type IconName } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { clientDisplayName, formatAddress } from '@/lib/clients/format'
import type { MapClient } from '@/lib/clients/types'
import { formatDayMonthGenitiveSr } from '@/lib/dates'
import {
  getGeolocationSnapshot,
  getServerGeolocationSnapshot,
  retryGeolocation,
  subscribeToGeolocation,
  type GeoStatus,
} from '@/lib/geolocation/store'
import { saveRouteSnapshot } from '@/lib/offline/snapshot'
import { hasLocation, lateDays } from '@/lib/pickups/optimistic'
import type { OptimizeResult, RouteStop, RoutingSource, TodayRoute } from '@/lib/pickups/types'
import { getSelection, getServerSelection, nextFocusToken, selectStop, subscribeToSelection } from '@/lib/route/selection'
import { getMobileMenuOpen, getServerMobileMenuOpen, subscribeToMobileMenu } from '@/lib/ui/mobile-menu'
import { useMediaQuery } from '@/lib/use-media-query'
import { MapControls } from './MapControls'
import type { MapFocus, MapOtherClient, MapStop } from './RouteMap'
import { RouteMapLazy } from './RouteMapLazy'
import { StatusSheet } from './StatusSheet'
import { StopPanel } from './StopPanel'
import { UndoToast, useToast } from './UndoToast'
import { useAutoOptimize, type OptimizeMode } from './useAutoOptimize'
import { useEnsureToday } from './useEnsureToday'
import { useRouteGeometry, type LineProblem } from './useRouteGeometry'
import {
  pendingChanges,
  previousChanges,
  statusMessage,
  useRouteStops,
  type ServiceChange,
} from './useRouteStops'

type RouteScreenProps = {
  route: TodayRoute
  /** Aktivni klijenti sa lokacijom koji danas nemaju odvoz (prekidač „Svi klijenti“). */
  otherClients: MapClient[]
  hasClients: boolean
  /** Prikaz iz snimka sa uređaja (nema interneta): snimak se ne upisuje ponovo. */
  fromSnapshot?: boolean
}

const NO_OTHERS: MapOtherClient[] = []
/** Dvostruki dodir na „Odvezeno“ ne sme da označi i sledeću stanicu. */
const DOUBLE_TAP_GUARD_MS = 700

const LINE_MESSAGES: Record<LineProblem, string> = {
  service: 'Linija rute je približna: servis za rute trenutno ne odgovara.',
  offline: 'Linija rute je približna: nema veze sa serverom.',
  session: 'Prijava je istekla. Osveži stranicu i prijavi se ponovo.',
  invalid: 'Linija rute je približna: neka stanica ima neispravnu lokaciju. Proveri pin klijenta.',
}

const GPS_MESSAGES: Partial<Record<GeoStatus, string>> = {
  denied: 'Lokacija je isključena. Dozvoli pristup lokaciji u podešavanjima pregledača.',
  unavailable: 'GPS signal trenutno nije dostupan.',
  unsupported: 'Pregledač ne daje lokaciju (potreban je HTTPS).',
  outside: 'Tvoja lokacija je van Kragujevca, pa se plava tačka ne prikazuje i ruta se ne računa od nje.',
}

/** Poruka posle „Optimizuj ponovo“; 'none' kad su bile 0–1 stanice sa lokacijom. */
const OPTIMIZED_MESSAGES: Record<RoutingSource | 'none', string> = {
  osrm: 'Ruta je optimizovana od tvoje lokacije.',
  straight_line: 'Ruta je optimizovana približno (vazdušna linija).',
  none: 'Za optimizaciju trebaju bar 2 stanice sa lokacijom na mapi.',
}

type Notice = {
  key: string
  icon: IconName | 'spinner'
  tone: 'info' | 'warning'
  text: string
  dismissible: boolean
}

function MapNotice({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="pointer-events-auto flex max-w-full items-start gap-2.5 rounded-xl border border-border bg-surface/95 py-2 pr-2 pl-3 text-sm shadow-md backdrop-blur sm:max-w-md"
    >
      <span className={cn('mt-0.5 shrink-0', notice.tone === 'warning' ? 'text-amber-600 dark:text-amber-400' : 'text-brand-700 dark:text-brand-300')}>
        {notice.icon === 'spinner' ? <Spinner /> : <Icon name={notice.icon} className="size-4" />}
      </span>
      <p className="min-w-0 flex-1 py-px">{notice.text}</p>
      {notice.dismissible ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Zatvori obaveštenje"
          className="-my-1 grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Icon name="close" className="size-4" />
        </button>
      ) : null}
    </div>
  )
}

/** Početna: mapa rute sa donjim panelom trenutne stanice. */
export function RouteScreen({ route, otherClients, hasClients, fromSnapshot = false }: RouteScreenProps) {
  const router = useRouter()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const { toast, show: showToast, dismiss: dismissToast } = useToast()
  const showError = useCallback((message: string) => showToast({ tone: 'error', message }), [showToast])

  const { stops, pending, done, current, total, sequence, setStatus, reorder, day, staleDay } = useRouteStops(
    route,
    showError,
  )
  const preparing = useEnsureToday(route.day, route.routeDay.prepared)
  const offline = useOffline()

  // Sveži podaci sa servera idu u snimak za rad bez interneta.
  useEffect(() => {
    if (!fromSnapshot) saveRouteSnapshot(route, { otherClients, hasClients })
  }, [fromSnapshot, route, otherClients, hasClients])

  const locatedPending = useMemo(() => pending.filter(hasLocation), [pending])
  const onOptimized = useCallback(
    (result: OptimizeResult, mode: OptimizeMode) => {
      if (!result.ok) showToast({ tone: 'error', message: result.message })
      else if (mode === 'manual') showToast({ tone: 'info', message: OPTIMIZED_MESSAGES[result.routing ?? 'none'] })
    },
    [showToast],
  )
  const { optimizing, optimize } = useAutoOptimize(route, locatedPending.length, onOptimized)

  const geo = useSyncExternalStore(subscribeToGeolocation, getGeolocationSnapshot, getServerGeolocationSnapshot)
  const selection = useSyncExternalStore(subscribeToSelection, getSelection, getServerSelection)
  const menuOpen = useSyncExternalStore(subscribeToMobileMenu, getMobileMenuOpen, getServerMobileMenuOpen)
  const worker = geo.status === 'ok' ? geo.position : null

  // Praćenje: uključeno dok radnik ne pomeri mapu ili ne izabere drugu stanicu.
  // token poredi „Moja lokacija“ sa izborom stanice iz liste Danas (noviji pobeđuje).
  const [follow, setFollow] = useState({ on: true, token: 0 })
  const following = follow.on && selection.focusToken <= follow.token
  const [localFocus, setLocalFocus] = useState<MapFocus | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [sheetStopId, setSheetStopId] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set())
  const [panelHeight, setPanelHeight] = useState(0)
  const lastMarkedAtRef = useRef(0)

  // <Activity> sakriva stranicu: meni statusa i poruka se gase (ne vraćaju se zastareli).
  useLayoutEffect(() => {
    return () => {
      setSheetStopId(null)
      dismissToast()
    }
  }, [dismissToast])

  // Visina panela: centar mape i atribucija idu iznad panela na telefonu.
  const panelRef = useCallback((node: HTMLElement | null) => {
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize?.[0]?.blockSize ?? node.getBoundingClientRect().height
      setPanelHeight(Math.round(height))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const selectedStop = selection.id ? (stops.find((stop) => stop.id === selection.id) ?? null) : null
  const displayed = selectedStop && selectedStop.id !== current?.id ? selectedStop : current
  const isCurrent = displayed !== null && displayed.id === current?.id
  const displayedId = displayed?.id ?? null
  const sheetStop = sheetStopId ? (stops.find((stop) => stop.id === sheetStopId) ?? null) : null

  // ---------------------------------------------------------------------------
  // Podaci za mapu
  // ---------------------------------------------------------------------------

  const mapStops = useMemo<MapStop[]>(
    () =>
      stops.filter(hasLocation).map((stop) => ({
        id: stop.id,
        latitude: stop.client.latitude,
        longitude: stop.client.longitude,
        name: clientDisplayName(stop.client),
        status: stop.status,
        number: sequence.get(stop.id) ?? null,
        late: lateDays(stop) > 0,
        active: stop.id === displayedId,
      })),
    [stops, sequence, displayedId],
  )

  const others = useMemo<MapOtherClient[]>(
    () =>
      showAll
        ? otherClients.map((client) => ({
            id: client.id,
            latitude: client.latitude,
            longitude: client.longitude,
            name: clientDisplayName(client),
            address: formatAddress(client),
          }))
        : NO_OTHERS,
    [showAll, otherClients],
  )

  const linePoints = useMemo(
    () =>
      locatedPending.map((stop) => ({
        id: stop.id,
        latitude: stop.client.latitude,
        longitude: stop.client.longitude,
      })),
    [locatedPending],
  )
  const line = useRouteGeometry(linePoints, worker)

  const focus = useMemo<MapFocus | null>(() => {
    const selectionFocus: MapFocus | null =
      selection.focusToken > 0 && selectedStop && hasLocation(selectedStop)
        ? {
            token: selection.focusToken,
            latitude: selectedStop.client.latitude,
            longitude: selectedStop.client.longitude,
            kind: 'stop',
          }
        : null
    if (!selectionFocus) return localFocus
    if (!localFocus) return selectionFocus
    return localFocus.token > selectionFocus.token ? localFocus : selectionFocus
  }, [selection.focusToken, selectedStop, localFocus])

  // ---------------------------------------------------------------------------
  // Radnje
  // ---------------------------------------------------------------------------

  const stopFollowing = useCallback(() => {
    setFollow((previous) => (previous.on ? { on: false, token: previous.token } : previous))
  }, [])

  const onSelectStop = useCallback(
    (id: string) => {
      selectStop(id === current?.id ? null : id)
      stopFollowing()
      // Dodir na marker otvara spušten panel, da se vidi izabrani klijent.
      setMinimized(false)
    },
    [current?.id, stopFollowing],
  )

  const openClient = useCallback((href: string) => router.push(href), [router])

  const onLocate = () => {
    const token = nextFocusToken()
    setFollow({ on: true, token })
    if (worker) {
      setLocalFocus({ token, latitude: worker.latitude, longitude: worker.longitude, zoom: 16, kind: 'worker' })
    } else if (geo.status === 'denied') {
      // Radnik je možda u međuvremenu dozvolio lokaciju u podešavanjima: GPS kreće iznova.
      retryGeolocation()
      showToast({
        tone: 'info',
        message: 'Ponovo tražim lokaciju. Ako je pristup blokiran, dozvoli ga u podešavanjima pregledača.',
      })
    } else {
      showToast({ tone: 'info', message: GPS_MESSAGES[geo.status] ?? 'Čekam GPS signal…' })
    }
  }

  // Rukovaoci za StopPanel su stabilni (useCallback), pa memo preskače panel kad se
  // menja samo GPS pozicija ili nešto drugo na mapi.

  /** Promena statusa usluga stanice, sa „Poništi“ (vraća prethodni status i razlog). */
  const changeStatus = useCallback(
    (stop: RouteStop, changes: ServiceChange[]) => {
      if (changes.length === 0) return
      const previous = previousChanges(stop, changes)
      setStatus(changes)
      const waiting = stop.services.filter((service) => service.status === 'pending')
      const finishes =
        waiting.length > 0 &&
        waiting.every((service) => changes.some((change) => change.id === service.id && change.status !== 'pending'))
      if (finishes && getSelection().id === stop.id) selectStop(null)
      showToast({
        tone: 'success',
        message: statusMessage(stop, changes),
        onUndo: () => setStatus(previous),
      })
    },
    [setStatus, showToast],
  )

  const onPickedUp = useCallback(
    (stop: RouteStop) => {
      const now = performance.now()
      if (now - lastMarkedAtRef.current < DOUBLE_TAP_GUARD_MS) return
      lastMarkedAtRef.current = now
      changeStatus(stop, pendingChanges(stop, { status: 'picked_up' }))
    },
    [changeStatus],
  )

  const onOther = useCallback((stop: RouteStop) => setSheetStopId(stop.id), [])
  const onToggleExpanded = useCallback(() => setExpanded((value) => !value), [])
  const onSetMinimized = useCallback((value: boolean) => setMinimized(value), [])

  const onGoNext = useCallback(
    (stop: RouteStop) => {
      reorder([stop.id, ...pending.filter((item) => item.id !== stop.id).map((item) => item.id)])
      selectStop(null)
    },
    [pending, reorder],
  )

  const onBackToCurrent = useCallback(() => {
    selectStop(null)
    if (current && hasLocation(current)) {
      const token = nextFocusToken()
      setFollow({ on: false, token })
      setLocalFocus({ token, latitude: current.client.latitude, longitude: current.client.longitude, kind: 'stop' })
    }
  }, [current])

  // ---------------------------------------------------------------------------
  // Obaveštenja na mapi
  // ---------------------------------------------------------------------------

  const notices: Notice[] = []
  if (staleDay) {
    notices.push({
      key: `stale-${day}`,
      icon: 'wifiOff',
      tone: 'warning',
      text: `Prikazani su podaci od ${formatDayMonthGenitiveSr(day)}. Poveži se na internet da se pripremi današnji dan.`,
      dismissible: false,
    })
  }
  if (optimizing) {
    notices.push({ key: 'optimizing', icon: 'spinner', tone: 'info', text: 'Optimizujem rutu…', dismissible: false })
  }
  const gpsMessage = GPS_MESSAGES[geo.status]
  if (gpsMessage) {
    notices.push({ key: `gps-${geo.status}`, icon: 'locate', tone: 'warning', text: gpsMessage, dismissible: true })
  }
  const { optimizedAt, startSource, routingSource } = route.routeDay
  // routingSource null: redosled nije računat (0–1 stanica sa lokacijom), pa početak nije bitan.
  if (optimizedAt && startSource && startSource !== 'gps' && routingSource !== null && pending.length > 0) {
    notices.push({
      key: `start-${optimizedAt}`,
      icon: 'alert',
      tone: 'warning',
      text:
        startSource === 'last_known'
          ? 'Ruta nije računata od tvoje stvarne lokacije, već od poslednje poznate pozicije.'
          : 'Ruta nije računata od tvoje stvarne lokacije, već od centra Kragujevca.',
      dismissible: true,
    })
  }
  if (routingSource === 'straight_line' && pending.length > 1) {
    notices.push({
      key: `routing-${optimizedAt}`,
      icon: 'route',
      tone: 'warning',
      text: 'Redosled je približan (vazdušna linija). Pokušaj „Optimizuj ponovo“ kasnije.',
      dismissible: true,
    })
  } else if (line?.approximate && line.problem) {
    notices.push({
      key: `line-${line.problem}`,
      icon: line.problem === 'session' ? 'alert' : 'route',
      tone: 'warning',
      text: LINE_MESSAGES[line.problem],
      dismissible: true,
    })
  }
  const visibleNotices = notices.filter((notice) => !dismissed.has(notice.key))

  const mapBottomInset = isDesktop ? 0 : panelHeight
  const toastBottom = isDesktop ? panelHeight + 16 + 12 : panelHeight + 12

  return (
    // isolate: mapa, kontrole i panel ostaju ispod fioke menija (☰).
    <div
      className="absolute inset-0 isolate overflow-hidden"
      style={{ '--dk-map-bottom': `${mapBottomInset}px` } as CSSProperties}
    >
      <div className="absolute inset-0 isolate">
        <RouteMapLazy
          stops={mapStops}
          others={others}
          line={line}
          worker={worker}
          following={following}
          bottomInset={mapBottomInset}
          focus={focus}
          onSelectStop={onSelectStop}
          onOpenClient={openClient}
          onUserPan={stopFollowing}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex items-start gap-3 p-3">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          {visibleNotices.map((notice) => (
            <MapNotice
              key={notice.key}
              notice={notice}
              onDismiss={() => setDismissed((previous) => new Set(previous).add(notice.key))}
            />
          ))}
        </div>
        <MapControls
          className="pointer-events-auto shrink-0"
          following={following}
          gpsOk={worker !== null}
          showAll={showAll}
          optimizing={optimizing}
          canOptimize={pending.length >= 2 && !offline}
          offline={offline}
          onLocate={onLocate}
          onToggleAll={() => setShowAll((value) => !value)}
          onOptimize={optimize}
        />
      </div>

      <UndoToast
        toast={toast}
        onDismiss={dismissToast}
        className="absolute inset-x-3 lg:right-auto lg:left-4 lg:w-[380px]"
        style={{ bottom: toastBottom }}
      />

      <StopPanel
        panelRef={panelRef}
        stop={displayed}
        isCurrent={isCurrent}
        sequence={displayed ? (sequence.get(displayed.id) ?? null) : null}
        remaining={pending.length}
        doneCount={done.length}
        total={total}
        preparing={preparing}
        hasClients={hasClients}
        hasCurrent={current !== null}
        expanded={expanded}
        minimized={minimized}
        hidden={menuOpen}
        onToggleExpanded={onToggleExpanded}
        onSetMinimized={onSetMinimized}
        onPickedUp={onPickedUp}
        onOther={onOther}
        onGoNext={onGoNext}
        onBackToCurrent={onBackToCurrent}
      />

      <StatusSheet
        stop={sheetStop}
        includePickedUp={false}
        onSelect={changeStatus}
        onClose={() => setSheetStopId(null)}
      />
    </div>
  )
}

export function RouteScreenSkeleton({ children }: { children?: ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-hidden" role="status" aria-label="Učitavam današnju rutu">
      <div className="absolute inset-0 grid place-items-center bg-surface-muted text-sm text-muted">
        <span className="flex animate-pulse items-center gap-2">
          <Icon name="map" className="size-5" />
          Učitavam rutu…
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 rounded-t-2xl border-t border-border bg-surface px-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] lg:inset-x-auto lg:bottom-4 lg:left-4 lg:w-[380px] lg:rounded-2xl lg:border lg:p-4">
        <div className="h-3 w-28 animate-pulse rounded bg-surface-muted" />
        <div className="h-5 w-48 animate-pulse rounded bg-surface-muted" />
        <div className="h-4 w-56 animate-pulse rounded bg-surface-muted" />
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div className="h-12 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-12 w-24 animate-pulse rounded-lg bg-surface-muted" />
        </div>
        <div className="h-12 animate-pulse rounded-lg bg-brand-100 dark:bg-brand-900/40" />
      </div>
      {children}
    </div>
  )
}
