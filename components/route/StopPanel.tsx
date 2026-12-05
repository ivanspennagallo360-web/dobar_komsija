'use client'

import Link from 'next/link'
import { memo, useId, useRef, type PointerEvent, type ReactNode, type Ref } from 'react'

import { Button, buttonClasses } from '@/components/ui/Button'
import { Icon, Spinner, type IconName } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import {
  clientDisplayName,
  clientSecondaryName,
  formatAddress,
  formatPhone,
  formatUnit,
} from '@/lib/clients/format'
import { formatTimeSr } from '@/lib/dates'
import { PICKUP_STATUS_LABELS, PICKUP_STATUS_TONES, SKIP_REASON_LABELS, lateLabel, pluralSr } from '@/lib/labels'
import { lateDays, pendingServices } from '@/lib/pickups/optimistic'
import type { RoutePickup, RouteStop } from '@/lib/pickups/types'
import { NavigateButton } from './NavigateButton'

type StopPanelProps = {
  panelRef?: Ref<HTMLElement>
  /** Stanica u panelu: izabrana ili trenutna. */
  stop: RouteStop | null
  isCurrent: boolean
  /** Redni broj stanice na čekanju (1 = trenutna). */
  sequence: number | null
  remaining: number
  doneCount: number
  total: number
  preparing: boolean
  hasClients: boolean
  hasCurrent: boolean
  expanded: boolean
  /** Panel je spušten: vidi se samo uska traka, a mapa skoro ceo ekran. */
  minimized: boolean
  /** Otvoren je meni (☰): panel se sakriva. */
  hidden: boolean
  onToggleExpanded: () => void
  onSetMinimized: (minimized: boolean) => void
  onPickedUp: (stop: RouteStop) => void
  onOther: (stop: RouteStop) => void
  onGoNext: (stop: RouteStop) => void
  onBackToCurrent: () => void
}

/** Povlačenje ručice za više od ovoliko piksela spušta ili podiže panel. */
const SWIPE_PX = 24

/**
 * Ručica na vrhu panela: dodir spušta ili podiže panel, a isto radi i povlačenje
 * nadole ili nagore. Tastatura: Enter ili razmak.
 */
function Handle({ minimized, onSetMinimized }: { minimized: boolean; onSetMinimized: (value: boolean) => void }) {
  const startRef = useRef<number | null>(null)
  const swipedRef = useRef(false)

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    startRef.current = event.clientY
    swipedRef.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = startRef.current
    startRef.current = null
    if (start === null) return
    const delta = event.clientY - start
    if (Math.abs(delta) < SWIPE_PX) return
    swipedRef.current = true
    onSetMinimized(delta > 0)
  }

  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        startRef.current = null
      }}
      onClick={() => {
        // Posle povlačenja stiže i klik: tada je panel već spušten ili podignut.
        if (swipedRef.current) {
          swipedRef.current = false
          return
        }
        onSetMinimized(!minimized)
      }}
      aria-label={minimized ? 'Podigni panel' : 'Spusti panel'}
      aria-expanded={!minimized}
      className="flex h-7 w-full shrink-0 touch-none items-center justify-center rounded-t-2xl focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 lg:hidden"
    >
      <span className="h-1.5 w-10 rounded-full bg-border" />
    </button>
  )
}

type FrameProps = {
  panelRef?: Ref<HTMLElement>
  label: string
  minimized: boolean
  hidden: boolean
  onSetMinimized: (value: boolean) => void
  /** Sadržaj spuštenog panela (jedan red). */
  summary: ReactNode
  children: ReactNode
}

/** Okvir panela: na telefonu donji panel preko cele širine, na računaru plutajuća kartica. */
function PanelFrame({ panelRef, label, minimized, hidden, onSetMinimized, summary, children }: FrameProps) {
  return (
    <section
      ref={panelRef}
      aria-label={label}
      aria-hidden={hidden || undefined}
      inert={hidden}
      className={cn(
        // Na telefonu panel ne prelazi preko stuba kontrola (vrh ~14 rem), osim na niskom ekranu.
        'pointer-events-auto absolute inset-x-0 bottom-0 z-[1000] flex max-h-[max(calc(100%-14.5rem),55%)] flex-col',
        'rounded-t-2xl border-t border-border bg-surface shadow-[0_-8px_30px_rgb(0_0_0/0.12)]',
        'transition-[opacity,translate] duration-200 ease-out',
        'lg:inset-x-auto lg:bottom-4 lg:left-4 lg:max-h-[calc(100%-2rem)] lg:w-[380px] lg:rounded-2xl lg:border lg:shadow-xl',
        hidden && 'invisible translate-y-6 opacity-0',
      )}
    >
      <Handle minimized={minimized} onSetMinimized={onSetMinimized} />
      {minimized ? (
        <button
          type="button"
          onClick={() => onSetMinimized(false)}
          aria-label={`Podigni panel: ${label}`}
          className="flex min-h-12 w-full items-center gap-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 lg:rounded-2xl lg:py-3"
        >
          <span className="flex min-w-0 flex-1 items-center gap-2.5">{summary}</span>
          <Icon name="chevronUp" className="size-5 shrink-0 text-muted" />
        </button>
      ) : (
        children
      )}
    </section>
  )
}

/** Dugme „Spusti panel“ u zaglavlju (vidljivo i na računaru, gde nema ručice). */
function MinimizeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Spusti panel"
      title="Spusti panel (vidi celu mapu)"
      className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
    >
      <Icon name="minimize" className="size-5" />
    </button>
  )
}

function Chip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
        className ?? 'bg-surface-muted text-foreground',
      )}
    >
      {children}
    </span>
  )
}

/** Usluga kao oznaka: na čekanju siva, završena u boji statusa. */
function ServiceChip({ service }: { service: RoutePickup }) {
  const status = service.status
  return (
    <Chip className={status !== 'pending' ? PICKUP_STATUS_TONES[status].badge : undefined}>
      {service.service_type.name}
      {service.source === 'one_off' ? <span className="font-normal opacity-80">· jednokratni</span> : null}
      {status !== 'pending' ? (
        <span className="font-normal">
          ·{' '}
          {service.status === 'skipped' && service.skip_reason
            ? SKIP_REASON_LABELS[service.skip_reason]
            : PICKUP_STATUS_LABELS[status]}
        </span>
      ) : null}
    </Chip>
  )
}

function DetailRow({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <Icon name={icon} className="mt-0.5 size-4 shrink-0 text-muted" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  )
}

function MessageBody({
  icon,
  title,
  onMinimize,
  children,
}: {
  icon: ReactNode
  title: string
  onMinimize: () => void
  children?: ReactNode
}) {
  return (
    <div className="relative flex flex-col items-center gap-3 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center lg:pt-5 lg:pb-5">
      <div className="absolute top-1 right-3 lg:top-3">
        <MinimizeButton onClick={onMinimize} />
      </div>
      {icon}
      <p className="px-8 font-semibold">{title}</p>
      {children}
    </div>
  )
}

/**
 * Panel trenutne ili izabrane stanice. memo: mapa se ponovo iscrtava pri svakoj GPS
 * poziciji, a panel samo kad mu se promene podaci (rukovaoci iz RouteScreen-a su stabilni).
 */
export const StopPanel = memo(function StopPanel(props: StopPanelProps) {
  const {
    panelRef,
    stop,
    isCurrent,
    sequence,
    remaining,
    doneCount,
    total,
    preparing,
    hasClients,
    hasCurrent,
    expanded,
    minimized,
    hidden,
    onToggleExpanded,
    onSetMinimized,
    onPickedUp,
    onOther,
    onGoNext,
    onBackToCurrent,
  } = props
  const detailsId = useId()
  const minimize = () => onSetMinimized(true)
  const frame = { panelRef, minimized, hidden, onSetMinimized }

  if (!stop) {
    if (preparing && total === 0) {
      return (
        <PanelFrame {...frame} label="Današnja ruta" summary={<SummaryText text="Pripremam današnju rutu…" />}>
          <MessageBody
            icon={<Spinner className="size-6 text-brand-700 dark:text-brand-300" />}
            title="Pripremam današnju rutu…"
            onMinimize={minimize}
          />
        </PanelFrame>
      )
    }
    if (total === 0) {
      return (
        <PanelFrame {...frame} label="Današnja ruta" summary={<SummaryText text="Danas nema zakazanih odvoza" />}>
          <MessageBody
            icon={<Icon name="today" className="size-8 text-muted" />}
            title="Danas nema zakazanih odvoza"
            onMinimize={minimize}
          >
            <p className="text-sm text-muted">
              {hasClients
                ? 'Odvozi se prave iz rasporeda klijenata i jednokratnih termina.'
                : 'Dodaj prvog klijenta; lokacija se nalazi sama iz adrese.'}
            </p>
            <Link
              href={hasClients ? '/klijenti' : '/klijenti/novi'}
              className={buttonClasses({ variant: hasClients ? 'secondary' : 'primary' })}
            >
              <Icon name={hasClients ? 'users' : 'plus'} className="size-4" />
              {hasClients ? 'Klijenti' : 'Novi klijent'}
            </Link>
          </MessageBody>
        </PanelFrame>
      )
    }
    return (
      <PanelFrame
        {...frame}
        label="Današnja ruta"
        summary={<SummaryText text={`Sve je urađeno · ${doneCount} od ${total}`} />}
      >
        <MessageBody
          icon={
            <span className="grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Icon name="check" className="size-6" />
            </span>
          }
          title="Svi odvozi za danas su završeni."
          onMinimize={minimize}
        >
          <p className="text-sm text-muted">
            Urađeno {doneCount} od {total}.
          </p>
          <Link href="/danas" className={buttonClasses({ variant: 'secondary' })}>
            <Icon name="today" className="size-4" />
            Pregled dana
          </Link>
        </MessageBody>
      </PanelFrame>
    )
  }

  const name = clientDisplayName(stop.client)
  const secondary = clientSecondaryName(stop.client)
  const unit = formatUnit(stop.client)
  const late = lateDays(stop)
  const pending = stop.status === 'pending'
  const waiting = pendingServices(stop)
  const several = stop.services.length > 1
  const hasLocation = stop.client.latitude !== null && stop.client.longitude !== null
  const serviceNotes = stop.services.filter((service) => service.notes)
  const skipNotes = stop.services.filter((service) => service.status === 'skipped' && service.skip_note)
  const hasDetails = Boolean(
    unit || stop.client.entry_code || stop.client.phone || stop.client.notes || serviceNotes.length || skipNotes.length,
  )

  const heading = pending
    ? `Stanica ${sequence ?? '?'} od ${remaining}`
    : `${PICKUP_STATUS_LABELS[stop.status]}${stop.completed_at ? ` · ${formatTimeSr(stop.completed_at)}` : ''}`

  const summary = (
    <>
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums',
          stop.status === 'pending'
            ? 'bg-brand-700 text-white dark:bg-brand-400 dark:text-brand-950'
            : PICKUP_STATUS_TONES[stop.status].dot,
        )}
      >
        {pending ? (sequence ?? '?') : <Icon name="check" className="size-4" />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-semibold">{name}</span>
        <span className="truncate text-xs text-muted">{heading}</span>
      </span>
    </>
  )

  return (
    <PanelFrame {...frame} label={`Stanica: ${name}`} summary={summary}>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-4">
        <header className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <p
              className={cn(
                'min-w-0 flex-1 truncate text-xs font-semibold tracking-wide uppercase',
                pending ? 'text-brand-700 dark:text-brand-300' : 'text-muted',
              )}
            >
              {heading}
            </p>
            {hasDetails ? (
              <button
                type="button"
                onClick={onToggleExpanded}
                aria-expanded={expanded}
                aria-controls={detailsId}
                className="-my-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500 lg:hidden"
              >
                Detalji
                <Icon name={expanded ? 'chevronUp' : 'chevronDown'} className="size-4" />
              </button>
            ) : null}
            <MinimizeButton onClick={minimize} />
          </div>
          <h2 className="text-lg leading-snug font-semibold break-words">{name}</h2>
          {secondary ? <p className="-mt-1 text-sm text-muted">{secondary}</p> : null}
          <p className="text-sm">
            {formatAddress(stop.client)}
            {unit ? <span className="text-muted"> · {unit}</span> : null}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {stop.services.map((service) => (
              <ServiceChip key={service.id} service={service} />
            ))}
            {late > 0 ? (
              <Chip className="bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300">{lateLabel(late)}</Chip>
            ) : null}
            {!hasLocation ? (
              <Chip className="bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300">
                <Icon name="pinOff" className="size-3.5" />
                Bez lokacije
              </Chip>
            ) : null}
          </div>
        </header>

        {hasDetails ? (
          <div
            id={detailsId}
            className={cn('flex-col gap-2.5 rounded-xl bg-surface-muted/70 p-3', expanded ? 'flex' : 'hidden lg:flex')}
          >
            {stop.client.entry_code ? (
              <DetailRow icon="key">
                <span className="text-muted">Interfon / šifra: </span>
                <span className="font-medium">{stop.client.entry_code}</span>
              </DetailRow>
            ) : null}
            {stop.client.phone ? (
              <DetailRow icon="phone">
                <a
                  href={`tel:${stop.client.phone}`}
                  className="font-medium text-brand-700 underline-offset-2 hover:underline dark:text-brand-300"
                >
                  Pozovi {formatPhone(stop.client.phone)}
                </a>
              </DetailRow>
            ) : null}
            {stop.client.notes ? (
              <DetailRow icon="note">
                <span className="whitespace-pre-line">{stop.client.notes}</span>
              </DetailRow>
            ) : null}
            {serviceNotes.map((service) => (
              <DetailRow key={`note-${service.id}`} icon="calendar">
                <span className="text-muted">
                  {several ? `${service.service_type.name}: ` : 'Za ovaj odvoz: '}
                </span>
                <span className="whitespace-pre-line">{service.notes}</span>
              </DetailRow>
            ))}
            {skipNotes.map((service) => (
              <DetailRow key={`skip-${service.id}`} icon="skip">
                {several ? <span className="text-muted">{service.service_type.name}: </span> : null}
                <span className="whitespace-pre-line">{service.skip_note}</span>
              </DetailRow>
            ))}
          </div>
        ) : null}

        {!isCurrent ? (
          <div className={cn('grid gap-2', pending && hasCurrent && 'min-[360px]:grid-cols-2')}>
            {pending && hasCurrent ? (
              <Button size="sm" variant="secondary" onClick={() => onGoNext(stop)}>
                <Icon name="route" className="size-4" />
                Idi ovde sledeće
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={onBackToCurrent}>
              <Icon name={hasCurrent ? 'chevronLeft' : 'close'} className="size-4" />
              {hasCurrent ? 'Nazad na trenutnu' : 'Zatvori'}
            </Button>
          </div>
        ) : null}

        {pending ? (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <NavigateButton
                name={name}
                latitude={stop.client.latitude}
                longitude={stop.client.longitude}
                address={stop.client.address}
                settlement={stop.client.settlement}
                className="h-12 w-full"
              />
              <Button variant="secondary" onClick={() => onOther(stop)} className="h-12" aria-label={`Drugi status: ${name}`}>
                <Icon name="more" className="size-4" />
                Drugo…
              </Button>
            </div>
            <Button variant="primary" onClick={() => onPickedUp(stop)} className="h-12 w-full text-base">
              <Icon name="check" className="size-5" />
              {waiting.length > 1
                ? `Odvezeno (${waiting.length} ${pluralSr(waiting.length, ['usluga', 'usluge', 'usluga'])})`
                : 'Odvezeno'}
            </Button>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => onOther(stop)} className="h-12 w-full">
            <Icon name="pencil" className="size-4" />
            Promeni status
          </Button>
        )}
      </div>
    </PanelFrame>
  )
})

function SummaryText({ text }: { text: string }) {
  return <span className="truncate font-semibold">{text}</span>
}
