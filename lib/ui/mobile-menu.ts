// Da li je fioka menija (☰) otvorena na telefonu. Mapa tada sakriva donji panel.
// Prodavnica stanja za useSyncExternalStore (kao lib/route/selection.ts).

let open = false
const listeners = new Set<() => void>()

export function setMobileMenuOpen(value: boolean) {
  if (open === value) return
  open = value
  listeners.forEach((listener) => listener())
}

export function subscribeToMobileMenu(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

export function getMobileMenuOpen(): boolean {
  return open
}

export function getServerMobileMenuOpen(): boolean {
  return false
}
