import Link from 'next/link'

import { Icon } from '@/components/ui/icons'
import {
  clientDisplayName,
  clientSecondaryName,
  formatAddress,
  formatPhone,
  formatUnit,
} from '@/lib/clients/format'
import type { ClientListItem } from '@/lib/clients/types'
import { formatDateSr } from '@/lib/dates'
import { describeScheduleShort } from '@/lib/schedule/describe'

export function LocationBadge({ client }: { client: Pick<ClientListItem, 'latitude' | 'location_accuracy'> }) {
  if (client.latitude === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-500/10 dark:text-red-300">
        <Icon name="pinOff" className="size-3.5" />
        Bez lokacije
      </span>
    )
  }
  if (client.location_accuracy === 'approximate') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
        ≈ Približno
      </span>
    )
  }
  return null
}

export function ClientCard({ client }: { client: ClientListItem }) {
  const name = clientDisplayName(client)
  const secondary = clientSecondaryName(client)
  const unit = formatUnit(client)
  const icon = client.client_type === 'business' ? 'briefcase' : client.building_type === 'apartment_building' ? 'building' : 'home'

  return (
    <li className="relative flex items-start gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-brand-300 dark:hover:border-brand-700">
      <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300">
        <Icon name={icon} className="size-5" />
      </span>

      <div className="min-w-0 flex-1">
        <Link
          href={`/klijenti/${client.id}`}
          className="block truncate font-semibold after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-500"
        >
          {name}
        </Link>
        {secondary ? <p className="truncate text-sm text-muted">{secondary}</p> : null}
        <p className="mt-0.5 truncate text-sm">
          {formatAddress(client)}
          {unit ? <span className="text-muted"> · {unit}</span> : null}
        </p>
        <p className="mt-0.5 truncate text-sm text-muted">{describeScheduleShort(client.schedule)}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
          {client.absent_until && client.archived_at === null ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              <Icon name="away" className="size-3.5" />
              Odsutan do {formatDateSr(client.absent_until)}
            </span>
          ) : null}
          <LocationBadge client={client} />
        </div>
      </div>

      {client.phone ? (
        <a
          href={`tel:${client.phone}`}
          aria-label={`Pozovi: ${name}, ${formatPhone(client.phone)}`}
          className="relative z-10 grid size-11 shrink-0 place-items-center rounded-full border border-border text-brand-700 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-brand-300"
        >
          <Icon name="phone" className="size-5" />
        </a>
      ) : null}
    </li>
  )
}
