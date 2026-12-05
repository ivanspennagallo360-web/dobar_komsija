'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { Icon, Spinner } from '@/components/ui/icons'
import { cn } from '@/lib/cn'

const controlClasses = cn(
  'grid size-11 place-items-center rounded-xl border border-border bg-surface/95 text-foreground shadow-md backdrop-blur transition-colors',
  'hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
  'disabled:pointer-events-none disabled:opacity-50',
)

const activeClasses =
  'border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-950 dark:text-brand-300 dark:hover:bg-brand-950'

function ControlButton({
  label,
  active = false,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(controlClasses, active && activeClasses)}
    >
      {children}
    </button>
  )
}

type MapControlsProps = {
  following: boolean
  gpsOk: boolean
  showAll: boolean
  optimizing: boolean
  canOptimize: boolean
  /** Nema interneta: optimizacija traži server. */
  offline?: boolean
  onLocate: () => void
  onToggleAll: () => void
  onOptimize: () => void
  className?: string
}

/** Kontrole mape, u stubu desno: Moja lokacija, Svi klijenti, Optimizuj ponovo i „+“. */
export function MapControls({
  following,
  gpsOk,
  showAll,
  optimizing,
  canOptimize,
  offline = false,
  onLocate,
  onToggleAll,
  onOptimize,
  className,
}: MapControlsProps) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <ControlButton
        label={following && gpsOk ? 'Mapa prati tvoju lokaciju' : 'Moja lokacija'}
        active={following && gpsOk}
        onClick={onLocate}
      >
        <Icon name="locate" className="size-5" />
      </ControlButton>
      <ControlButton
        label={showAll ? 'Sakrij ostale klijente' : 'Prikaži sve klijente'}
        pressed={showAll}
        active={showAll}
        onClick={onToggleAll}
      >
        <Icon name="layers" className="size-5" />
      </ControlButton>
      <ControlButton label={offline ? 'Optimizuj ponovo (traži internet)' : 'Optimizuj ponovo'} disabled={!canOptimize || optimizing} onClick={onOptimize}>
        {optimizing ? <Spinner className="size-5" /> : <Icon name="route" className="size-5" />}
      </ControlButton>
      <Link
        href="/klijenti/novi"
        aria-label="Novi klijent"
        title="Novi klijent"
        className="mt-1 grid size-11 place-items-center rounded-xl bg-brand-700 text-white shadow-md transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:bg-brand-400 dark:text-brand-950 dark:hover:bg-brand-300"
      >
        <Icon name="plus" className="size-6" />
      </Link>
    </div>
  )
}
