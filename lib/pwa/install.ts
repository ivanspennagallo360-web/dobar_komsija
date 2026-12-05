// Instalacija aplikacije (PWA). Chrome/Edge na Androidu i računaru šalju
// `beforeinstallprompt` jednom, odmah po učitavanju; događaj se ovde čuva da bi dugme
// „Instaliraj“ u Podešavanjima moglo da ga iskoristi i kasnije. Modul se učitava u
// korenskom layoutu (ServiceWorkerRegistrar), pa slušalac postoji od početka.

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallState = 'installed' | 'available' | 'ios' | 'unavailable'

let deferred: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function isIos(): boolean {
  const ua = navigator.userAgent
  // iPadOS se predstavlja kao Mac, ali ima ekran na dodir.
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as InstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    emit()
  })
}

export function subscribeToInstall(listener: () => void) {
  listeners.add(listener)
  const media = window.matchMedia('(display-mode: standalone)')
  media.addEventListener('change', listener)
  return () => {
    listeners.delete(listener)
    media.removeEventListener('change', listener)
  }
}

export function getInstallState(): InstallState {
  if (installed || isStandalone()) return 'installed'
  if (deferred) return 'available'
  if (isIos()) return 'ios'
  return 'unavailable'
}

export function getServerInstallState(): InstallState {
  return 'unavailable'
}

/** Otvara prozor pregledača za instalaciju; vraća da li je korisnik prihvatio. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  deferred = null
  emit()
  await event.prompt()
  const choice = await event.userChoice
  return choice.outcome === 'accepted'
}
