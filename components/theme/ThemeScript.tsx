import { THEME_INIT_SCRIPT } from '@/lib/theme'

/** Ide u <head>: čita localStorage i postavlja .dark pre iscrtavanja, pa nema treptanja. */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
}
