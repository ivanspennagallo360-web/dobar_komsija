import { pluralSr } from '@/lib/labels'

// Tekst zbirnog obaveštenja za sutrašnje usluge (bez zavisnosti od servera, pa se testira).

export type ReminderItem = { serviceTypeName: string; clientName: string }

const MAX_NAMES = 2

/** „Sutra: 3 usluge“ / „Kabasti otpad ×2, Šut ×1 · Petrović, Ilić i još 1“. */
export function buildReminderMessage(items: ReminderItem[]): { title: string; body: string } {
  const count = items.length
  const title = `Sutra: ${count} ${pluralSr(count, ['usluga', 'usluge', 'usluga'])}`

  const byType = new Map<string, number>()
  for (const item of items) byType.set(item.serviceTypeName, (byType.get(item.serviceTypeName) ?? 0) + 1)
  const types = [...byType.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sr-Latn'))
    .map(([name, n]) => `${name} ×${n}`)
    .join(', ')

  const names = [...new Set(items.map((item) => item.clientName))]
  const shown = names.slice(0, MAX_NAMES).join(', ')
  const rest = names.length - MAX_NAMES
  const clients = rest > 0 ? `${shown} i još ${rest}` : shown

  return { title, body: clients ? `${types} · ${clients}` : types }
}
