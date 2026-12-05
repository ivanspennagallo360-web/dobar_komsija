'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useOffline } from 'next/offline'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

import { Button, buttonClasses } from '@/components/ui/Button'
import { Icon, Spinner, type IconName } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { clientDisplayName, formatAddress } from '@/lib/clients/format'
import { formatDayMonthGenitiveSr, formatTimeSr } from '@/lib/dates'
import { PICKUP_STATUS_LABELS, PICKUP_STATUS_TONES, SKIP_REASON_LABELS, pluralSr } from '@/lib/labels'
import { saveRouteSnapshot } from '@/lib/offline/snapshot'
import { hasLocation } from '@/lib/pickups/optimistic'
import type { FinalStatus, OptimizeResult, RouteStop, RoutingSource, TodayRoute } from '@/lib/pickups/types'
import { selectStop } from '@/lib/route/selection'
import { SortableStopList } from './SortableStopList'
import { StatusSheet } from './StatusSheet'
import { UndoToast, useToast } from './UndoToast'
import { useAutoOptimize, type OptimizeMode } from './useAutoOptimize'
import { useEnsureToday } from './useEnsureToday'
import { previousChanges, statusMessage, useRouteStops, type ServiceChange } from './useRouteStops'

const STATUS_ICONS: Record<FinalStatus, IconName> = {
  picked_up: 'check',
  skipped: 'skip',
  no_garbage: 'trash',
  cancelled: 'ban',
}

const STATUS_ORDER: FinalStatus[] = ['picked_up', 'skipped', 'no_garbage', 'cancelled']

/** Poruka posle „Optimizuj ponovo“; 'none' kad su bile 0–1 stanice sa lokacijom. */
const OPTIMIZED_MESSAGES: Record<RoutingSource | 'none', string> = {
  osrm: 'Ruta je optimizovana.',
  straight_line: 'Ruta je optimizovana približno (vazdušna linija).',
  none: 'Za optimizaciju trebaju bar 2 stanice sa lokacijom na mapi.',
}

function SectionTitle({ icon, title, count }: { icon: IconName; title: string; count: number }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted uppercase">
      <Icon name={icon} className="size-4" />
      {title}
      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs tabular-nums normal-case">{count}</span>
    </h2>
  )
}

function EmptyBox({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-8 text-center">
      {icon}
      {children}
    </div>
  )
}

/** Ekran Danas: napredak, preostale stanice (prevlačenje) i urađene. */
export function DanasScreen({ route, fromSnapshot = false }: { route: TodayRoute; fromSnapshot?: boolean }) {
  const router = useRouter()
  const { toast, show: showToast, dismiss: dismissToast } = useToast()
  const showError = useCallback((message: string) => showToast({ tone: 'error', message }), [showToast])

  const { stops, pending, done, total, setStatus, reorder, day, staleDay } = useRouteStops(route, showError)
  const preparing = useEnsureToday(route.day, route.routeDay.prepared)
  const offline = useOffline()

  // Sveži podaci sa servera idu u snimak za rad bez interneta.
  useEffect(() => {
    if (!fromSnapshot) saveRouteSnapshot(route)
  }, [fromSnapshot, route])
  const locatedCount = useMemo(() => pending.filter(hasLocation).length, [pending])

  const onOptimized = useCallback(
    (result: OptimizeResult, mode: OptimizeMode) => {
      if (!result.ok) showToast({ tone: 'error', message: result.message })
      else if (mode === 'manual') showToast({ tone: 'info', message: OPTIMIZED_MESSAGES[result.routing ?? 'none'] })
    },
    [showToast],
  )
  const { optimizing, optimize } = useAutoOptimize(route, locatedCount, onOptimized)

  const [sheetStopId, setSheetStopId] = useState<string | null>(null)
  const sheetStop = sheetStopId ? (stops.find((stop) => stop.id === sheetStopId) ?? null) : null

  // <Activity> sakriva stranicu: meni statusa i poruka se gase.
  useLayoutEffect(() => {
    return () => {
      setSheetStopId(null)
      dismissToast()
    }
  }, [dismissToast])

  const changeStatus = (stop: RouteStop, changes: ServiceChange[]) => {
    if (changes.length === 0) return
    const previous = previousChanges(stop, changes)
    setStatus(changes)
    showToast({ tone: 'success', message: statusMessage(stop, changes), onUndo: () => setStatus(previous) })
  }

  const openOnMap = (stop: RouteStop) => {
    selectStop(stop.id, { focus: true })
    router.push('/')
  }

  const doneCount = done.length
  const percent = total > 0 ? Math.round((doneCount / total) * 100) : 0
  const counts = STATUS_ORDER.map((status) => ({
    status,
    count: done.filter((stop) => stop.status === status).length,
  })).filter((item) => item.count > 0)

  return (
    <div className="flex flex-col gap-6">
      {staleDay ? (
        <p
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <Icon name="wifiOff" className="mt-0.5 size-4 shrink-0" />
          Prikazani su podaci od {formatDayMonthGenitiveSr(day)}. Poveži se na internet da se pripremi današnji dan.
        </p>
      ) : null}
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <p className="text-sm text-muted">Urađeno</p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
              {doneCount} <span className="text-base font-normal text-muted">od {total}</span>
            </p>
          </div>
          <p className="text-sm text-muted">
            {pending.length > 0
              ? `Preostalo ${pending.length} ${pluralSr(pending.length, ['stanica', 'stanice', 'stanica'])}`
              : total > 0
                ? 'Sve je urađeno'
                : null}
          </p>
        </div>

        <div
          role="progressbar"
          aria-label="Urađeno danas"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={doneCount}
          className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-muted"
        >
          <div
            className="h-full rounded-full bg-brand-600 transition-[width] duration-300 dark:bg-brand-400"
            style={{ width: `${percent}%` }}
          />
        </div>

        {counts.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {counts.map(({ status, count }) => (
              <li
                key={status}
                className={cn('rounded-full px-2 py-0.5 text-xs font-medium', PICKUP_STATUS_TONES[status].badge)}
              >
                {PICKUP_STATUS_LABELS[status]} {count}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={optimize} disabled={optimizing || offline || pending.length < 2}>
            {optimizing ? <Spinner /> : <Icon name={offline ? 'wifiOff' : 'route'} className="size-4" />}
            {optimizing ? 'Optimizujem…' : offline ? 'Optimizuj (traži internet)' : 'Optimizuj ponovo'}
          </Button>
          <Link href="/" className={buttonClasses({ variant: 'secondary' })}>
            <Icon name="map" className="size-4" />
            Mapa
          </Link>
          {preparing && !offline ? (
            <span className="flex items-center gap-2 text-sm text-muted">
              <Spinner />
              Pripremam dan…
            </span>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle icon="route" title="Preostalo" count={pending.length} />
        {pending.length > 0 ? (
          <>
            <SortableStopList
              stops={pending}
              onReorder={reorder}
              onOpen={openOnMap}
              onMenu={(stop) => setSheetStopId(stop.id)}
            />
            <p className="text-xs text-muted">
              Prevuci ručicu da promeniš redosled. Dodir na stanicu je otvara na mapi.
            </p>
          </>
        ) : total === 0 ? (
          <EmptyBox icon={<Icon name="today" className="size-8 text-muted" />}>
            <p className="font-medium">{preparing ? 'Pripremam današnju rutu…' : 'Danas nema zakazanih odvoza.'}</p>
            <p className="text-sm text-muted">Odvozi se prave iz rasporeda klijenata i jednokratnih termina.</p>
            <Link href="/klijenti" className={buttonClasses({ variant: 'secondary' })}>
              <Icon name="users" className="size-4" />
              Klijenti
            </Link>
          </EmptyBox>
        ) : (
          <EmptyBox
            icon={
              <span className="grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Icon name="check" className="size-6" />
              </span>
            }
          >
            <p className="font-medium">Svi odvozi za danas su završeni.</p>
          </EmptyBox>
        )}
      </section>

      {done.length > 0 ? (
        <section className="flex flex-col gap-3">
          <SectionTitle icon="check" title="Urađeno" count={done.length} />
          <ul className="flex flex-col gap-2">
            {done.map((stop) => (
              <DoneRow key={stop.id} stop={stop} onOpen={() => setSheetStopId(stop.id)} />
            ))}
          </ul>
          <p className="text-xs text-muted">Status može da se promeni ili vrati na čekanje do kraja dana.</p>
        </section>
      ) : null}

      <UndoToast
        toast={toast}
        onDismiss={dismissToast}
        className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] lg:left-[calc(260px+1rem)]"
      />

      <StatusSheet
        stop={sheetStop}
        includePickedUp
        onSelect={changeStatus}
        onClose={() => setSheetStopId(null)}
      />
    </div>
  )
}

function DoneRow({ stop, onOpen }: { stop: RouteStop; onOpen: () => void }) {
  if (stop.status === 'pending') return null
  const name = clientDisplayName(stop.client)
  const detail =
    stop.status === 'skipped' && stop.skip_reason
      ? [SKIP_REASON_LABELS[stop.skip_reason], stop.skip_note].filter(Boolean).join(': ')
      : null

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${name}: ${PICKUP_STATUS_LABELS[stop.status]}. Promeni status`}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface p-3.5 text-left shadow-xs transition-colors hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:hover:border-brand-700"
      >
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', PICKUP_STATUS_TONES[stop.status].dot)}>
          <Icon name={STATUS_ICONS[stop.status]} className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{name}</span>
          <span className="truncate text-sm text-muted">{formatAddress(stop.client)}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className={cn('rounded-full px-2 py-0.5 font-medium', PICKUP_STATUS_TONES[stop.status].badge)}>
              {PICKUP_STATUS_LABELS[stop.status]}
            </span>
            {stop.completed_at ? <span className="text-muted tabular-nums">{formatTimeSr(stop.completed_at)}</span> : null}
            <span className="text-muted">{stop.services.map((service) => service.service_type.name).join(', ')}</span>
          </span>
          {detail ? <span className="mt-1 line-clamp-2 text-sm text-muted">{detail}</span> : null}
        </span>
        <Icon name="chevronRight" className="size-4 shrink-0 text-muted" />
      </button>
    </li>
  )
}
