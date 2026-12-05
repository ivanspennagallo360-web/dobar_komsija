// Tema: 'light' | 'dark' | 'system'. Podrazumevano je svetla.
// Izbor se pamti u localStorage (ne u kolačiću: čitanje kolačića u root layout-u
// bi sa cacheComponents sve rute učinilo dinamičkim).

export type ThemePreference = 'light' | 'dark' | 'system'

export const THEME_STORAGE_KEY = 'theme'
export const DEFAULT_THEME: ThemePreference = 'light'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/**
 * Inline skripta za <head>: postavlja klasu .dark pre prvog iscrtavanja.
 * Mora da ostane u skladu sa readThemePreference/applyTheme ispod.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var d=t==='dark'||(t==='system'&&window.matchMedia('${DARK_QUERY}').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

export function readThemePreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return value === 'dark' || value === 'system' || value === 'light' ? value : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function applyTheme(preference: ThemePreference = readThemePreference()) {
  const dark =
    preference === 'dark' ||
    (preference === 'system' && window.matchMedia(DARK_QUERY).matches)
  document.documentElement.classList.toggle('dark', dark)
}

const listeners = new Set<() => void>()

/** Za useSyncExternalStore: promene u ovom i u drugim tabovima. */
export function subscribeToTheme(onChange: () => void) {
  listeners.add(onChange)
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function setThemePreference(preference: ThemePreference) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // localStorage nije dostupan (privatni režim); tema važi do osvežavanja.
  }
  applyTheme(preference)
  listeners.forEach((listener) => listener())
}

export function watchSystemTheme(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
