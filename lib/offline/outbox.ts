import { routeReducer } from '@/lib/pickups/optimistic'
import type { RoutePickup } from '@/lib/pickups/types'
import { syncOpSchema, type StatusOpPayload, type SyncOp } from './schema'

// Red izmena (statusi i redosled) u localStorage, da označavanje radi i bez interneta.
// Prodavnica stanja za useSyncExternalStore, po uzoru na lib/theme.ts: promene u ovom
// tabu idu kroz slušaoce, a iz drugih tabova kroz događaj `storage`.
//
// Izmena je u redu dok je server ne primeni. Posle toga dobija sentAt (vreme servera)
// i ostaje u prikazu dok ne stignu podaci sa servera noviji od tog trenutka, pa se
// prikaz posle slanja ne vraća na trenutak na staro.

export const OUTBOX_KEY = 'dk:outbox:v1'

export type OutboxOp = SyncOp & {
  /** Server je primenio izmenu (vreme servera, ISO). */
  sentAt?: string
}

/** Poslate izmene starije od ovoga se brišu i kad novi podaci ne stignu. */
const SENT_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000

const EMPTY: OutboxOp[] = []

let cache: OutboxOp[] | null = null
const listeners = new Set<() => void>()

function parseOp(value: unknown): OutboxOp | null {
  if (typeof value !== 'object' || value === null) return null
  const parsed = syncOpSchema.safeParse(value)
  if (!parsed.success) return null
  const sentAt = (value as { sentAt?: unknown }).sentAt
  return typeof sentAt === 'string' ? { ...parsed.data, sentAt } : parsed.data
}

function read(): OutboxOp[] {
  try {
    const raw = window.localStorage.getItem(OUTBOX_KEY)
    if (!raw) return EMPTY
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return EMPTY
    // Neispravne stavke (npr. iz starije verzije aplikacije) se preskaču.
    return parsed.map(parseOp).filter((op): op is OutboxOp => op !== null)
  } catch {
    return EMPTY
  }
}

function write(ops: OutboxOp[]) {
  cache = ops.length === 0 ? EMPTY : ops
  try {
    if (ops.length === 0) window.localStorage.removeItem(OUTBOX_KEY)
    else window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(ops))
  } catch {
    // localStorage nije dostupan (privatni režim, pun prostor): red važi do osvežavanja.
  }
  listeners.forEach((listener) => listener())
}

export function getOutbox(): OutboxOp[] {
  if (cache === null) cache = read()
  return cache
}

export function getServerOutbox(): OutboxOp[] {
  return EMPTY
}

/** Ponovo čita red iz localStorage (drugi tab je možda u međuvremenu poslao izmene). */
export function reloadOutbox(): OutboxOp[] {
  cache = read()
  return cache
}

export function subscribeToOutbox(onChange: () => void) {
  listeners.add(onChange)
  const onStorage = (event: StorageEvent) => {
    if (event.key !== OUTBOX_KEY && event.key !== null) return
    cache = null
    onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function isUnsent(op: OutboxOp): boolean {
  return op.sentAt === undefined
}

export function pendingCount(ops: OutboxOp[]): number {
  return ops.reduce((count, op) => count + (isUnsent(op) ? 1 : 0), 0)
}

function newOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

/**
 * Uklanja izmene koje nova izmena čini nepotrebnim (samo neposlate, istog dana):
 * - novi status istog odvoza zamenjuje stariji (važi poslednji);
 * - novi redosled zamenjuje stariji (svaki redosled je ceo spisak).
 * Izmena od juče ostaje: server je primenjuje kao jučerašnju.
 */
export function compact(ops: OutboxOp[], added: OutboxOp): OutboxOp[] {
  const kept = ops.filter((op) => {
    if (!isUnsent(op) || op.day !== added.day || op.kind !== added.kind) return true
    if (op.kind === 'order') return false
    return added.kind === 'status' && op.payload.id !== added.payload.id
  })
  return [...kept, added]
}

/**
 * Dodaje izmenu u red. Neispravna izmena (npr. preskočeno bez razloga) se ne upisuje i
 * vraća se null: server bi odbio celo slanje, pa bi zaglavila i ostale izmene.
 */
function enqueue(op: OutboxOp): OutboxOp | null {
  const parsed = syncOpSchema.safeParse(op)
  if (!parsed.success) return null
  write(compact(getOutbox(), parsed.data))
  return parsed.data
}

export function enqueueStatus(payload: StatusOpPayload, day: string): OutboxOp | null {
  return enqueue({ opId: newOpId(), kind: 'status', day, at: new Date().toISOString(), payload })
}

export function enqueueOrder(ids: string[], day: string): OutboxOp | null {
  return enqueue({ opId: newOpId(), kind: 'order', day, at: new Date().toISOString(), payload: { ids } })
}

/** Server je primenio ove izmene. */
export function markSent(opIds: string[], serverTime: string) {
  if (opIds.length === 0) return
  const sent = new Set(opIds)
  write(reloadOutbox().map((op) => (sent.has(op.opId) ? { ...op, sentAt: serverTime } : op)))
}

/** Izmene koje server neće primeniti (pravilo ili podatak): izlaze iz reda i iz prikaza. */
export function drop(opIds: string[]) {
  if (opIds.length === 0) return
  const dropped = new Set(opIds)
  write(reloadOutbox().filter((op) => !dropped.has(op.opId)))
}

/**
 * Poslate izmene koje su već u podacima sa servera (učitanim posle slanja) izlaze iz
 * reda. Vremena su oba sa servera, pa sat telefona ne utiče.
 */
export function pruneSent(loadedAt: string) {
  const ops = getOutbox()
  const now = Date.now()
  const kept = ops.filter(
    (op) => isUnsent(op) || (op.sentAt! >= loadedAt && now - Date.parse(op.sentAt!) < SENT_MAX_AGE_MS),
  )
  if (kept.length !== ops.length) write(kept)
}

export function clearOutbox() {
  write(EMPTY)
}

/**
 * Prikaz: podaci sa servera (ili snimak), pa redom izmene iz reda.
 * Redosled važi samo za dan kad je napravljen; status se primenjuje na odvoz po id-ju
 * (odvoza kog nema u spisku se ne tiče).
 */
export function applyOutbox(pickups: RoutePickup[], ops: OutboxOp[], day: string): RoutePickup[] {
  let result = pickups
  for (const op of ops) {
    if (op.kind === 'status') {
      result = routeReducer(result, {
        type: 'status',
        id: op.payload.id,
        status: op.payload.status,
        skipReason: op.payload.skipReason,
        skipNote: op.payload.skipNote,
        at: op.at,
      })
    } else if (op.day === day) {
      result = routeReducer(result, { type: 'order', ids: op.payload.ids })
    }
  }
  return result
}
