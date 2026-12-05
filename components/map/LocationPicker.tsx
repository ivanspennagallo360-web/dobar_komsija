'use client'

import dynamic from 'next/dynamic'
import { useCallback, useRef, useState, type ReactNode } from 'react'

import { geocodeAction } from '@/app/(app)/klijenti/actions'
import { Button } from '@/components/ui/Button'
import { Icon, Spinner } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import type { GeocodeResult } from '@/lib/geocoding/nominatim'
import type { Enums } from '@/lib/supabase/database.types'
import { MapSkeleton } from './MapSkeleton'

const PickerMap = dynamic(() => import('./PickerMap'), {
  ssr: false,
  loading: () => <MapSkeleton />,
})

type Accuracy = Enums<'location_accuracy'>

export type LocationValue = {
  latitude: number
  longitude: number
  accuracy: Accuracy
}

type Found = Extract<GeocodeResult, { status: 'found' }>

/** Ishod jedne pretrage; 'stale' znači da ga je zamenio noviji zahtev ili ručni pin. */
type GeocodeOutcome = 'found' | 'proposal' | 'not_found' | 'kept_manual' | 'error' | 'skipped' | 'stale'

/** Šta forma sme da uradi pri čuvanju, posle pretrage za trenutnu adresu. */
export type SettleResult =
  | { kind: 'ready'; location: LocationValue | null }
  /** Pin je ručno postavljen, a za novu adresu je nađena lokacija: radnik bira. */
  | { kind: 'needs_decision' }
  /** Pretraga za ovu adresu upravo nije uspela. */
  | { kind: 'error' }

type PickerStatus =
  | { kind: 'idle' }
  | { kind: 'saved' }
  | { kind: 'loading' }
  | { kind: 'found'; accuracy: 'exact' | 'approximate'; label: string }
  | { kind: 'not_found' }
  | { kind: 'error' }
  | { kind: 'manual' }
  | { kind: 'kept_manual'; reason: 'not_found' | 'declined' }
  | { kind: 'proposal'; result: Found }
  | { kind: 'removed' }

export function locationQueryKey(address: string, settlement: string) {
  return `${address.trim().toLowerCase()}|${settlement.trim().toLowerCase()}`
}

/**
 * Stanje lokacije u formi klijenta. Forma poziva geocode() na blur adrese
 * i na promenu naselja; zastareli odgovori se ignorišu (id zahteva).
 * Pre čuvanja forma poziva settle(): ono sačeka pretragu koja je u toku ili je
 * pokrene ako se adresa promenila (npr. Enter bez napuštanja polja).
 */
export function useLocationPicker(initial: LocationValue | null, initialQuery: string | null) {
  const initialStatus: PickerStatus = initial ? { kind: 'saved' } : { kind: 'idle' }
  const [location, setLocationState] = useState<LocationValue | null>(initial)
  const [status, setStatusState] = useState<PickerStatus>(initialStatus)
  const [focusKey, setFocusKey] = useState(0)
  // Ref-ovi daju najnovije vrednosti i posle await-a (stanje se ažurira tek sa render-om).
  const locationRef = useRef<LocationValue | null>(initial)
  const statusRef = useRef<PickerStatus>(initialStatus)
  const lastQueryRef = useRef(initialQuery)
  const requestIdRef = useRef(0)
  const inflightRef = useRef<{ query: string; promise: Promise<GeocodeOutcome> } | null>(null)

  const setLocation = useCallback((next: LocationValue | null) => {
    locationRef.current = next
    setLocationState(next)
  }, [])

  const setStatus = useCallback((next: PickerStatus) => {
    statusRef.current = next
    setStatusState(next)
  }, [])

  const applyFound = useCallback(
    (result: Found) => {
      setLocation({ latitude: result.latitude, longitude: result.longitude, accuracy: result.accuracy })
      setStatus({ kind: 'found', accuracy: result.accuracy, label: result.label })
      setFocusKey((key) => key + 1)
    },
    [setLocation, setStatus],
  )

  const geocode = useCallback(
    (address: string, settlement: string, { force = false } = {}): Promise<GeocodeOutcome> => {
      const trimmedAddress = address.trim()
      if (trimmedAddress.length < 3) return Promise.resolve('skipped')
      const query = locationQueryKey(address, settlement)
      const inflight = inflightRef.current
      if (!force && inflight?.query === query) return inflight.promise
      if (!force && query === lastQueryRef.current) return Promise.resolve('skipped')
      // Upit se pamti i kad ne uspe: ponovo ga šalju samo „Pokušaj ponovo“ i „Nađi po adresi“,
      // pa drugi klik na „Sačuvaj“ posle greške čuva bez nove pretrage.
      lastQueryRef.current = query

      const requestId = ++requestIdRef.current
      setStatus({ kind: 'loading' })

      const promise = (async (): Promise<GeocodeOutcome> => {
        let result: GeocodeResult
        try {
          result = await geocodeAction(trimmedAddress, settlement.trim())
        } catch {
          result = { status: 'error' }
        }
        if (requestId !== requestIdRef.current) return 'stale'

        const hasManualPin = locationRef.current?.accuracy === 'manual'

        if (result.status === 'found') {
          // Ručno postavljen pin se ne prepisuje tiho: prvo pitamo.
          if (hasManualPin) {
            setStatus({ kind: 'proposal', result })
            return 'proposal'
          }
          applyFound(result)
          return 'found'
        }

        if (result.status === 'not_found') {
          if (hasManualPin) {
            setStatus({ kind: 'kept_manual', reason: 'not_found' })
            return 'kept_manual'
          }
          setLocation(null)
          setStatus({ kind: 'not_found' })
          return 'not_found'
        }

        setStatus({ kind: 'error' })
        return 'error'
      })()

      const entry = { query, promise }
      inflightRef.current = entry
      void promise.finally(() => {
        if (inflightRef.current === entry) inflightRef.current = null
      })
      return promise
    },
    [applyFound, setLocation, setStatus],
  )

  /** Pre čuvanja: lokacija mora da odgovara adresi koja se čuva. */
  const settle = useCallback(
    async (address: string, settlement: string): Promise<SettleResult> => {
      let outcome = await geocode(address, settlement)
      // Noviji zahtev (npr. promena naselja) je zamenio ovaj: sačekaj poslednji.
      while (outcome === 'stale' && inflightRef.current) outcome = await inflightRef.current.promise
      if (outcome === 'error') return { kind: 'error' }
      if (statusRef.current.kind === 'proposal') return { kind: 'needs_decision' }
      return { kind: 'ready', location: locationRef.current }
    },
    [geocode],
  )

  const pick = useCallback(
    (latitude: number, longitude: number) => {
      requestIdRef.current++ // poništava upit koji je u toku
      inflightRef.current = null
      setLocation({ latitude, longitude, accuracy: 'manual' })
      setStatus({ kind: 'manual' })
    },
    [setLocation, setStatus],
  )

  const acceptProposal = useCallback((result: Found) => applyFound(result), [applyFound])

  const declineProposal = useCallback(() => {
    setStatus({ kind: 'kept_manual', reason: 'declined' })
  }, [setStatus])

  const remove = useCallback(() => {
    requestIdRef.current++
    inflightRef.current = null
    setLocation(null)
    setStatus({ kind: 'removed' })
  }, [setLocation, setStatus])

  return { location, status, focusKey, geocode, settle, pick, acceptProposal, declineProposal, remove }
}

export type LocationPickerState = ReturnType<typeof useLocationPicker>

// ---------------------------------------------------------------------------
// Prikaz
// ---------------------------------------------------------------------------

type Tone = 'neutral' | 'success' | 'warning' | 'danger'

const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-muted text-foreground',
  success: 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200',
  warning: 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200',
  danger: 'bg-red-50 text-red-900 dark:bg-red-500/10 dark:text-red-200',
}

function StatusBox({ tone, icon, children }: { tone: Tone; icon: ReactNode; children: ReactNode }) {
  return (
    <div role="status" className={cn('flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm', TONES[tone])}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

const SAVED_TEXT: Record<Accuracy, string> = {
  exact: 'Tačna lokacija',
  approximate: 'Približna lokacija, proveri pin',
  manual: 'Ručno postavljen pin',
}

type LocationPickerProps = {
  picker: LocationPickerState
  address: string
  settlement: string
  error?: string
  /** Poruka forme kad čuvanje čeka odluku o lokaciji. */
  notice?: string
}

/** Prikaz lokacije u formi. Lokaciju u FormData upisuje forma pri čuvanju (vidi settle()). */
export function LocationPicker({ picker, address, settlement, error, notice }: LocationPickerProps) {
  const { location, status } = picker
  const canSearch = address.trim().length >= 3
  const search = () => void picker.geocode(address, settlement, { force: true })

  let statusBox: ReactNode = null
  switch (status.kind) {
    case 'idle':
      statusBox = (
        <StatusBox tone="neutral" icon={<Icon name="pin" className="size-4" />}>
          Lokacija se traži sama kad uneseš adresu. Možeš i da klikneš na mapu.
        </StatusBox>
      )
      break
    case 'saved':
      statusBox = location ? (
        <StatusBox
          tone={location.accuracy === 'approximate' ? 'warning' : 'success'}
          icon={<Icon name={location.accuracy === 'approximate' ? 'alert' : 'check'} className="size-4" />}
        >
          {SAVED_TEXT[location.accuracy]}
        </StatusBox>
      ) : null
      break
    case 'loading':
      statusBox = (
        <StatusBox tone="neutral" icon={<Spinner />}>
          Tražim adresu…
        </StatusBox>
      )
      break
    case 'found':
      statusBox =
        status.accuracy === 'exact' ? (
          <StatusBox tone="success" icon={<Icon name="check" className="size-4" />}>
            Tačna lokacija <span className="text-current/75">· {status.label}</span>
          </StatusBox>
        ) : (
          <StatusBox tone="warning" icon={<Icon name="alert" className="size-4" />}>
            Približna lokacija, proveri pin <span className="text-current/75">· {status.label}</span>
          </StatusBox>
        )
      break
    case 'not_found':
      statusBox = (
        <StatusBox tone="danger" icon={<Icon name="pinOff" className="size-4" />}>
          Adresa nije pronađena. Klikni na mapu da postaviš pin ili sačuvaj bez lokacije.
        </StatusBox>
      )
      break
    case 'error':
      statusBox = (
        <StatusBox tone="danger" icon={<Icon name="alert" className="size-4" />}>
          <p>Pretraga adrese trenutno ne radi. Postavi pin ručno ili pokušaj ponovo.</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={search} disabled={!canSearch}>
            Pokušaj ponovo
          </Button>
        </StatusBox>
      )
      break
    case 'manual':
      statusBox = (
        <StatusBox tone="neutral" icon={<Icon name="pin" className="size-4" />}>
          Pin je postavljen ručno.
        </StatusBox>
      )
      break
    case 'kept_manual':
      statusBox = (
        <StatusBox tone="neutral" icon={<Icon name="pin" className="size-4" />}>
          {status.reason === 'not_found'
            ? 'Nova adresa nije pronađena. Pin je ostao gde si ga postavio.'
            : 'Pin je ostao gde si ga postavio.'}
        </StatusBox>
      )
      break
    case 'proposal':
      statusBox = (
        <StatusBox tone="warning" icon={<Icon name="pin" className="size-4" />}>
          <p>
            Pronađena je nova adresa ({status.result.label}). Pomeri pin na novu adresu?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => picker.acceptProposal(status.result)}>
              Pomeri pin
            </Button>
            <Button size="sm" variant="secondary" onClick={picker.declineProposal}>
              Zadrži moj pin
            </Button>
          </div>
        </StatusBox>
      )
      break
    case 'removed':
      statusBox = (
        <StatusBox tone="neutral" icon={<Icon name="pinOff" className="size-4" />}>
          Klijent će biti sačuvan bez lokacije.
        </StatusBox>
      )
      break
  }

  return (
    <div className="flex flex-col gap-3">
      {notice ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-medium text-red-900 dark:bg-red-500/10 dark:text-red-200"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {notice}
        </p>
      ) : null}
      {statusBox}
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="isolate h-64 overflow-hidden rounded-xl border border-border sm:h-80">
        <PickerMap location={location} focusKey={picker.focusKey} onPick={picker.pick} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={search}
          disabled={!canSearch || status.kind === 'loading'}
        >
          <Icon name="search" className="size-4" />
          Nađi po adresi
        </Button>
        {location ? (
          <Button size="sm" variant="ghost" onClick={picker.remove}>
            <Icon name="pinOff" className="size-4" />
            Ukloni lokaciju
          </Button>
        ) : null}
        <p className="text-xs text-muted sm:ml-auto">Klik na mapu postavlja pin; pin možeš i da prevučeš.</p>
      </div>
    </div>
  )
}
