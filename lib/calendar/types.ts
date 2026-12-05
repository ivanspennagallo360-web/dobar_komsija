import type { Enums } from '@/lib/supabase/database.types'
import type { ServiceClient, VisibleStatus } from '@/lib/pickups/types'

/** Zbir jednog dana u mesecu (calendar_month). */
export type CalendarDaySummary = {
  day: string
  /** Različiti klijenti (bez otkazanih). */
  clients: number
  /** Odvezeno ili bez otpada. */
  done: number
  skipped: number
  cancelled: number
  /** Na čekanju ili planirano po rasporedu. */
  pending: number
  oneOffs: number
}

export type CalendarItemStatus = VisibleStatus | 'projected'

/** Stavka dana: stvaran odvoz ili termin po rasporedu (pickupId = null). */
export type CalendarItem = {
  key: string
  pickupId: string | null
  scheduleId: string | null
  client: ServiceClient
  serviceType: { id: string; name: string }
  source: Enums<'pickup_source'>
  status: CalendarItemStatus
  skipReason: Enums<'skip_reason'> | null
  skipNote: string | null
  cancelReason: Enums<'cancel_reason'> | null
  completedAt: string | null
  notes: string | null
  /** Klijent je odsutan tog dana. */
  absent: boolean
  archived: boolean
}

export type CalendarAbsence = {
  id: string
  client: ServiceClient
  startDate: string
  endDate: string
}

export type CalendarDay = {
  day: string
  items: CalendarItem[]
  absences: CalendarAbsence[]
}
