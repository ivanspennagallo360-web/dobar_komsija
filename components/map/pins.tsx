import L from 'leaflet'

import type { Enums } from '@/lib/supabase/database.types'

// Pinovi kao L.divIcon sa Tailwind klasama (bez slika).
// Tačna i ručna lokacija: pun tirkizni pin. Približna: isprekidan obrub sa „≈“.

const PIN_PATH = 'M15 1.5C7.5 1.5 1.5 7.4 1.5 14.8 1.5 24.9 15 38.5 15 38.5s13.5-13.6 13.5-23.7C28.5 7.4 22.5 1.5 15 1.5Z'

const SOLID_PIN = `
<svg viewBox="0 0 30 40" width="30" height="40" class="text-brand-700 drop-shadow-md dark:text-brand-400" aria-hidden="true">
  <path d="${PIN_PATH}" fill="currentColor" stroke="white" stroke-width="2" />
  <circle cx="15" cy="14.5" r="5" fill="white" />
</svg>`

const APPROXIMATE_PIN = `
<svg viewBox="0 0 30 40" width="30" height="40" class="text-brand-700 drop-shadow-md dark:text-brand-300" aria-hidden="true">
  <path d="${PIN_PATH}" class="fill-surface" fill-opacity="0.92" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 3" />
  <text x="15" y="20" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">≈</text>
</svg>`

type Accuracy = Enums<'location_accuracy'>

const cache = new Map<string, L.DivIcon>()

function makeIcon(key: string, html: string) {
  let icon = cache.get(key)
  if (!icon) {
    icon = L.divIcon({
      className: 'dk-pin',
      html,
      iconSize: [30, 40],
      iconAnchor: [15, 39],
      popupAnchor: [0, -34],
      tooltipAnchor: [12, -24],
    })
    cache.set(key, icon)
  }
  return icon
}

export function clientPinIcon(accuracy: Accuracy) {
  return accuracy === 'approximate'
    ? makeIcon('approximate', APPROXIMATE_PIN)
    : makeIcon('solid', SOLID_PIN)
}
