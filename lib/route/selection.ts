// Izabrana stanica: mala klijentska prodavnica stanja (useSyncExternalStore).
// Nije u URL-u: ?stop= bi na svaku promenu ponovo učitavao ceo dan sa servera,
// a pod <Activity> bi zastareo. Deli je mapa i ekran Danas.

export type SelectionSnapshot = {
  id: string | null
  /** Raste kad izbor traži da mapa doleti do stanice (npr. dodir u listi Danas). */
  focusToken: number
}

const EMPTY: SelectionSnapshot = { id: null, focusToken: 0 }

let snapshot: SelectionSnapshot = EMPTY
let focusCounter = 0
const listeners = new Set<() => void>()

/** Zajednički brojač za zahteve „doleti do…“ (mapa uzima najnoviji). */
export function nextFocusToken(): number {
  focusCounter += 1
  return focusCounter
}

export function subscribeToSelection(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

export function getSelection(): SelectionSnapshot {
  return snapshot
}

export function getServerSelection(): SelectionSnapshot {
  return EMPTY
}

export function selectStop(id: string | null, { focus = false }: { focus?: boolean } = {}) {
  if (snapshot.id === id && !focus) return
  snapshot = { id, focusToken: focus ? nextFocusToken() : snapshot.focusToken }
  listeners.forEach((listener) => listener())
}
