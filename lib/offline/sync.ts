import { MAX_SYNC_OPS, type SyncOp, type SyncResponse, type SyncResult } from './schema'
import { drop, isUnsent, markSent, reloadOutbox, type OutboxOp } from './outbox'

// Slanje reda izmena na POST /api/sinhronizacija, najviše jedno slanje u isto vreme
// (i između tabova, preko Web Locks gde postoje).
//
// Okidači (components/offline/OutboxSync.tsx i useRouteStops): nova izmena, povratak
// veze, povratak u aplikaciju, pokretanje i na 30 s dok red nije prazan.
// Mrežna greška → ponovni pokušaj sa rastućim razmakom (2 s … 60 s).
// 401 → izmene ostaju, poruka „Prijavi se ponovo…“.
// Greška za jednu izmenu (pravilo ili podatak) → izmena se uklanja, poruka ide ekranu.

export type SyncProblem = 'network' | 'server' | 'unauthorized'

export type SyncState = {
  sending: boolean
  problem: SyncProblem | null
  /** Red je ispražnjen posle problema (za kratku poruku „Sve je sačuvano“). */
  recoveredAt: number | null
}

const INITIAL: SyncState = { sending: false, problem: null, recoveredAt: null }
const RETRY_MIN_MS = 2_000
const RETRY_MAX_MS = 60_000

let state: SyncState = INITIAL
const stateListeners = new Set<() => void>()
const errorListeners = new Set<(message: string) => void>()
/** Poruke o odbijenim izmenama dok nijedan ekran ne sluša (isporučuju se prvom). */
let undelivered: string[] = []
let refresh: (() => void) | null = null

let running: Promise<void> | null = null
let again = false
let failures = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined

function setState(next: Partial<SyncState>) {
  state = { ...state, ...next }
  stateListeners.forEach((listener) => listener())
}

export function getSyncState(): SyncState {
  return state
}

export function getServerSyncState(): SyncState {
  return INITIAL
}

export function subscribeToSyncState(onChange: () => void) {
  stateListeners.add(onChange)
  return () => {
    stateListeners.delete(onChange)
  }
}

/** Ekran sa rutom prikazuje poruke o izmenama koje server nije prihvatio. */
export function subscribeToSyncErrors(onError: (message: string) => void) {
  errorListeners.add(onError)
  if (undelivered.length > 0) {
    const messages = undelivered
    undelivered = []
    messages.forEach(onError)
  }
  return () => {
    errorListeners.delete(onError)
  }
}

function reportError(message: string) {
  if (errorListeners.size === 0) undelivered = [...undelivered, message].slice(-5)
  else errorListeners.forEach((listener) => listener(message))
}

/** Posle uspešnog slanja: sveži podaci sa servera (router.refresh iz OutboxSync). */
export function setSyncRefresh(handler: (() => void) | null) {
  refresh = handler
}

function scheduleRetry() {
  clearTimeout(retryTimer)
  const delay = Math.min(RETRY_MIN_MS * 2 ** failures, RETRY_MAX_MS)
  failures += 1
  retryTimer = setTimeout(() => void flushOutbox(), delay)
}

/** Veza se vratila: odmah šalje, bez čekanja na razmak. */
export function resetSyncBackoff() {
  failures = 0
  clearTimeout(retryTimer)
}

function fail(problem: SyncProblem) {
  setState({ sending: false, problem, recoveredAt: null })
  // Istekla prijava se ne popravlja ponovnim slanjem: čeka povratak u aplikaciju ili 30 s.
  if (problem !== 'unauthorized') scheduleRetry()
}

function toRequestOp(op: OutboxOp): SyncOp {
  const { sentAt: _sentAt, ...rest } = op
  void _sentAt
  return rest
}

function isSyncResponse(value: unknown): value is SyncResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as SyncResponse).results) &&
    typeof (value as SyncResponse).serverTime === 'string'
  )
}

/** Jedno slanje; vraća true ako u redu ima još neposlatih izmena za odmah. */
async function sendBatch(): Promise<boolean> {
  const unsent = reloadOutbox().filter(isUnsent)
  if (unsent.length === 0) {
    if (state.problem !== null || state.sending) {
      setState({ sending: false, problem: null, recoveredAt: state.problem ? Date.now() : state.recoveredAt })
    }
    return false
  }

  const batch = unsent.slice(0, MAX_SYNC_OPS)
  setState({ sending: true })

  let response: Response
  try {
    response = await fetch('/api/sinhronizacija', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops: batch.map(toRequestOp) }),
      cache: 'no-store',
    })
  } catch {
    fail('network')
    return false
  }

  if (response.status === 401) {
    fail('unauthorized')
    return false
  }
  const data: unknown = response.ok ? await response.json().catch(() => null) : null
  if (!isSyncResponse(data)) {
    fail('server')
    return false
  }

  const sent: string[] = []
  const rejected: SyncResult[] = []
  let retry = false
  for (const result of data.results) {
    if (result.ok) sent.push(result.opId)
    else if (result.retry) retry = true
    else rejected.push(result)
  }

  markSent(sent, data.serverTime)
  drop(rejected.map((result) => result.opId))
  // Ista poruka za više izmena (npr. obe usluge iste stanice) se prikazuje jednom.
  new Set(rejected.map((result) => result.message ?? 'Promena nije sačuvana.')).forEach(reportError)
  if (sent.length > 0 || rejected.length > 0) refresh?.()

  if (retry) {
    fail('server')
    return false
  }

  failures = 0
  clearTimeout(retryTimer)
  const more = reloadOutbox().some(isUnsent)
  if (!more) {
    setState({ sending: false, problem: null, recoveredAt: state.problem ? Date.now() : state.recoveredAt })
  }
  return more
}

async function flushLoop() {
  do {
    again = false
    if (await sendBatch()) again = true
  } while (again)
}

/** Šalje neposlate izmene. Poziv za vreme slanja samo traži još jedan krug. */
export function flushOutbox(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  running = (async () => {
    try {
      if (locks) {
        // Drugi tab već šalje (red je zajednički): ovaj proverava ponovo za 2 s.
        await locks.request('dk-outbox', { ifAvailable: true }, async (lock) => {
          if (lock) await flushLoop()
          else {
            clearTimeout(retryTimer)
            retryTimer = setTimeout(() => void flushOutbox(), RETRY_MIN_MS)
          }
        })
      } else {
        await flushLoop()
      }
    } catch {
      fail('network')
    } finally {
      running = null
    }
  })()
  return running
}

/** Odjava: zaustavlja ponovne pokušaje i briše stanje. */
export function resetSync() {
  clearTimeout(retryTimer)
  failures = 0
  undelivered = []
  setState(INITIAL)
}
