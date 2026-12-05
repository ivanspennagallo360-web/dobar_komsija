import L from 'leaflet'

import type { VisibleStatus } from '@/lib/pickups/types'

// Markeri rute kao L.divIcon sa Tailwind klasama (bez slika), sa kešom kao pins.tsx.
// Klase moraju biti pune reči u izvornom kodu (Tailwind ih tako pronalazi).

export type StopPinOptions = {
  status: VisibleStatus
  /** Redni broj stanice na čekanju (1 = trenutna). */
  number: number | null
  late: boolean
  /** Stanica prikazana u panelu: veći krug sa prstenom, iznad ostalih. */
  active: boolean
}

const LATE_CORNER =
  '<span class="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-white bg-red-600 dark:border-zinc-900"></span>'

const CHECK_SVG =
  '<svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>'
const CROSS_SVG =
  '<svg viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'

const DONE_CLASSES: Record<Exclude<VisibleStatus, 'pending'>, string> = {
  picked_up: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950',
  skipped: 'bg-amber-500 text-white dark:bg-amber-400 dark:text-amber-950',
  no_garbage: 'bg-zinc-400 text-white dark:bg-zinc-500 dark:text-zinc-950',
  cancelled: 'bg-red-600 text-white dark:bg-red-500 dark:text-red-950',
}

const DONE_CONTENT: Record<Exclude<VisibleStatus, 'pending'>, string> = {
  picked_up: CHECK_SVG,
  skipped: '<span class="text-sm font-extrabold leading-none">!</span>',
  no_garbage: '<span class="text-base font-extrabold leading-none">–</span>',
  cancelled: CROSS_SVG,
}

const cache = new Map<string, L.DivIcon>()

function icon(key: string, html: string, size: number) {
  let cached = cache.get(key)
  if (!cached) {
    cached = L.divIcon({
      className: 'dk-pin',
      html,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    })
    cache.set(key, cached)
  }
  return cached
}

export function stopPinIcon({ status, number, late, active }: StopPinOptions): L.DivIcon {
  const corner = late ? LATE_CORNER : ''

  if (status === 'pending') {
    const label = number ?? ''
    if (active) {
      return icon(
        `pending-active-${label}-${late}`,
        `<span class="relative grid size-11 place-items-center rounded-full border-[3px] border-white bg-brand-700 text-base font-bold text-white shadow-lg ring-4 ring-brand-500/35 dark:border-brand-950 dark:bg-brand-400 dark:text-brand-950">${label}${corner}</span>`,
        44,
      )
    }
    return icon(
      `pending-${label}-${late}`,
      `<span class="relative grid size-8 place-items-center rounded-full border-2 border-white bg-brand-700 text-[13px] font-bold text-white shadow-md dark:border-brand-950 dark:bg-brand-400 dark:text-brand-950">${label}${corner}</span>`,
      32,
    )
  }

  if (active) {
    return icon(
      `${status}-active`,
      `<span class="relative grid size-10 place-items-center rounded-full border-[3px] border-white shadow-lg ring-4 ring-zinc-500/30 dark:border-zinc-900 ${DONE_CLASSES[status]}">${DONE_CONTENT[status]}</span>`,
      40,
    )
  }
  return icon(
    status,
    `<span class="relative grid size-7 place-items-center rounded-full border-2 border-white shadow-md dark:border-zinc-900 ${DONE_CLASSES[status]}">${DONE_CONTENT[status]}</span>`,
    28,
  )
}

/** Radnik: plava tačka sa talasom (bez talasa kad korisnik ne želi animacije). */
export const workerIcon = () =>
  icon(
    'worker',
    '<span class="relative grid size-6 place-items-center"><span class="absolute inset-0 rounded-full bg-sky-400/40 motion-safe:animate-ping"></span><span class="relative size-4 rounded-full border-[3px] border-white bg-sky-500 shadow-md dark:border-zinc-900"></span></span>',
    24,
  )
