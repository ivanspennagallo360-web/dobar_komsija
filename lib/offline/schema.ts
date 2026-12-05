import { z } from 'zod'

import { SKIP_NOTE_MAX } from '@/lib/pickups/schema'

// Izmene iz reda (lib/offline/outbox.ts) koje browser šalje na POST /api/sinhronizacija.

export const MAX_SYNC_OPS = 200

const statusPayload = z
  .object({
    id: z.guid(),
    status: z.enum(['pending', 'picked_up', 'skipped', 'no_garbage', 'cancelled']),
    skipReason: z.enum(['gate_locked', 'nobody_home', 'no_access', 'other']).nullable(),
    skipNote: z.string().trim().max(SKIP_NOTE_MAX).nullable(),
  })
  .refine(
    (value) =>
      value.status !== 'skipped' ||
      (value.skipReason !== null && (value.skipReason !== 'other' || Boolean(value.skipNote))),
    { message: 'Za preskočen odvoz treba razlog.' },
  )

const base = {
  opId: z.string().min(1).max(64),
  /** Dan (Beograd) kad je izmena napravljena. */
  day: z.iso.date(),
  /** Vreme izmene (ISO). */
  at: z.iso.datetime({ offset: true }),
}

export const syncOpSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('status'), payload: statusPayload }),
  z.object({ ...base, kind: z.literal('order'), payload: z.object({ ids: z.array(z.guid()).max(200) }) }),
])

export const syncRequestSchema = z.object({ ops: z.array(syncOpSchema).min(1).max(MAX_SYNC_OPS) })

export type SyncOp = z.output<typeof syncOpSchema>
export type StatusOpPayload = Extract<SyncOp, { kind: 'status' }>['payload']

export type SyncResult = {
  opId: string
  ok: boolean
  /** Privremena greška (baza nedostupna): izmena ostaje u redu i šalje se ponovo. */
  retry?: boolean
  code?: string
  message?: string
}

export type SyncResponse = { results: SyncResult[]; serverTime: string }
