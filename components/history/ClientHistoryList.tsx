import { cn } from '@/lib/cn'
import { capitalizeSr, formatDateSr, formatTimeSr, weekdayNameSr } from '@/lib/dates'
import { PICKUP_STATUS_TONES, SKIP_REASON_LABELS, pickupStatusLabel } from '@/lib/labels'
import type { ClientHistory, HistoryPickup } from '@/lib/pickups/types'

/** Brojevi iz istorije klijenta: odvezeno ukupno i ostali ishodi. */
export function ClientHistoryTotals({ totals }: { totals: ClientHistory['totals'] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="col-span-2 rounded-xl bg-surface-muted/70 p-3 sm:col-span-1">
        <dt className="text-sm text-muted">Ukupno odvezeno</dt>
        <dd className="text-3xl font-semibold tabular-nums">{totals.picked_up}</dd>
        <dd className="text-xs text-muted">
          {totals.last_picked_up ? `Poslednji: ${formatDateSr(totals.last_picked_up)}` : 'Još nije bilo odvoza'}
        </dd>
      </div>
      <TotalTile label="Nema otpada" value={totals.no_garbage} />
      <TotalTile label="Preskočeno" value={totals.skipped} />
      <TotalTile label="Otkazano" value={totals.cancelled} />
    </dl>
  )
}

function TotalTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-surface-muted/70 p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function detail(pickup: HistoryPickup): string | null {
  const parts: string[] = []
  if (pickup.status === 'skipped' && pickup.skip_reason) {
    parts.push(pickup.skip_reason === 'other' && pickup.skip_note ? pickup.skip_note : SKIP_REASON_LABELS[pickup.skip_reason])
    if (pickup.skip_reason !== 'other' && pickup.skip_note) parts.push(pickup.skip_note)
  }
  if (pickup.notes) parts.push(pickup.notes)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** Spisak odvoza (najnoviji prvi): datum, usluga, ishod. */
export function ClientHistoryList({ pickups }: { pickups: HistoryPickup[] }) {
  return (
    <ul className="divide-y divide-border">
      {pickups.map((pickup) => {
        const note = detail(pickup)
        const tone = PICKUP_STATUS_TONES[pickup.status]
        return (
          <li key={pickup.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="w-24 shrink-0 text-sm">
              <p className="font-medium tabular-nums">{formatDateSr(pickup.scheduled_date)}</p>
              <p className="text-xs text-muted">{capitalizeSr(weekdayNameSr(pickup.scheduled_date))}</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', tone.badge)}>
                  {pickupStatusLabel(pickup.status, pickup.cancel_reason)}
                </span>
                <span className="text-sm">
                  {pickup.service_type.name}
                  {pickup.source === 'one_off' ? <span className="text-muted"> · jednokratna</span> : null}
                </span>
                {pickup.status === 'picked_up' && pickup.completed_at ? (
                  <span className="text-xs text-muted tabular-nums">u {formatTimeSr(pickup.completed_at)}</span>
                ) : null}
              </p>
              {note ? <p className="mt-0.5 text-sm break-words text-muted">{note}</p> : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
