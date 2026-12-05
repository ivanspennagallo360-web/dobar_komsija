import 'server-only'

import webpush, { WebPushError } from 'web-push'

import { clientDisplayName } from '@/lib/clients/format'
import { addDaysIso, belgradeHour, todayInBelgrade } from '@/lib/dates'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildReminderMessage, type ReminderItem } from './summary'

// Push obaveštenja (Web Push, VAPID). Šalje ih samo server:
// - cron (pg_cron → POST /api/push/podsetnici) svakih 15 min od 18 do 24 h u Beogradu
// - after() u akciji, kad se posle 18 h zakaže usluga za sutra
// Usluge se pre slanja atomski „preuzimaju“ (claim_due_reminders), pa isto ne ide dvaput.

/** Od kog sata (Beograd) se šalje podsetnik za sutra. */
export const REMINDER_HOUR = 18
/** Koliko dugo push servis čuva obaveštenje ako je telefon isključen. */
const TTL_SECONDS = 12 * 60 * 60

type PushPayload = { title: string; body: string; tag: string; url: string }
type SubscriptionRow = { id: string; endpoint: string; p256dh: string; auth: string }

export type SendResult = {
  status: 'sent' | 'nothing_due' | 'before_hour' | 'not_configured' | 'failed'
  sent: number
}

function vapidConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT
  if (!publicKey || !privateKey || !subject || !process.env.SUPABASE_SECRET_KEY) return false
  webpush.setVapidDetails(subject, publicKey, privateKey)
  return true
}

/** Šalje na sve pretplate; 404/410 brišu pretplatu, uspeh upisuje last_success_at. */
async function deliver(subscriptions: SubscriptionRow[], payload: PushPayload): Promise<number> {
  const admin = createAdminClient()
  const body = JSON.stringify(payload)
  let sent = 0
  const succeeded: string[] = []
  const gone: string[] = []

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          body,
          // topic: novo obaveštenje istog dana zamenjuje neisporučeno staro (najviše 32 znaka).
          { TTL: TTL_SECONDS, urgency: 'normal', topic: payload.tag.slice(0, 32) },
        )
        sent++
        succeeded.push(subscription.id)
      } catch (error) {
        if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
          gone.push(subscription.id)
        } else {
          console.error('Push nije poslat:', error instanceof WebPushError ? error.statusCode : error)
        }
      }
    }),
  )

  if (gone.length > 0) await admin.from('push_subscriptions').delete().in('id', gone)
  if (succeeded.length > 0) {
    await admin.from('push_subscriptions').update({ last_success_at: new Date().toISOString() }).in('id', succeeded)
  }
  return sent
}

/**
 * Podsetnik za sutrašnje jednokratne usluge. Pre 18 h (Beograd) ne radi ništa.
 * Ako ima nepodsećenih usluga, šalje JEDNO zbirno obaveštenje za sve sutrašnje usluge
 * (tag po danu, pa novo zamenjuje staro na telefonu).
 */
export async function sendDueReminders(now: Date = new Date()): Promise<SendResult> {
  if (belgradeHour(now) < REMINDER_HOUR) return { status: 'before_hour', sent: 0 }
  if (!vapidConfigured()) return { status: 'not_configured', sent: 0 }

  const admin = createAdminClient()
  const tomorrow = addDaysIso(todayInBelgrade(now), 1)

  const { data: claimed, error: claimError } = await admin.rpc('claim_due_reminders', { p_day: tomorrow })
  if (claimError) {
    console.error('claim_due_reminders:', claimError)
    return { status: 'failed', sent: 0 }
  }
  if (claimed.length === 0) return { status: 'nothing_due', sent: 0 }

  const [servicesResult, subscriptionsResult] = await Promise.all([
    admin
      .from('pickups')
      .select('id, service_type:service_types(name), client:clients!inner(client_type, full_name, company_name)')
      .eq('source', 'one_off')
      .eq('status', 'pending')
      .eq('scheduled_date', tomorrow)
      .is('client.archived_at', null),
    admin.from('push_subscriptions').select('id, endpoint, p256dh, auth'),
  ])

  const claimedIds = claimed.map((row) => row.pickup_id)
  const release = async () => {
    // Slanje nije uspelo: usluge se vraćaju, pa ih sledeći cron pokušava ponovo.
    await admin.from('pickups').update({ reminded_at: null }).in('id', claimedIds)
  }

  if (servicesResult.error || subscriptionsResult.error) {
    console.error('Podsetnik (učitavanje):', servicesResult.error ?? subscriptionsResult.error)
    await release()
    return { status: 'failed', sent: 0 }
  }
  if (subscriptionsResult.data.length === 0) {
    // Nijedan uređaj nije prijavljen: usluge ostaju nepodsećene, pa podsetnik stiže ako
    // se obaveštenja uključe kasnije iste večeri.
    await release()
    return { status: 'nothing_due', sent: 0 }
  }

  const items: ReminderItem[] = servicesResult.data.map((row) => ({
    serviceTypeName: row.service_type.name,
    clientName: clientDisplayName(row.client),
  }))
  const message = buildReminderMessage(items)
  const sent = await deliver(subscriptionsResult.data, {
    ...message,
    tag: `usluge-${tomorrow}`,
    url: `/predstojece#${tomorrow}`,
  })

  if (sent === 0) {
    await release()
    return { status: 'failed', sent: 0 }
  }
  return { status: 'sent', sent }
}

/** Probno obaveštenje na sve pretplate korisnika. */
export async function sendTestPush(userId: string): Promise<SendResult> {
  if (!vapidConfigured()) return { status: 'not_configured', sent: 0 }
  const admin = createAdminClient()
  const { data, error } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId)
  if (error) {
    console.error('Probno obaveštenje (učitavanje):', error)
    return { status: 'failed', sent: 0 }
  }
  if (data.length === 0) return { status: 'nothing_due', sent: 0 }

  const sent = await deliver(data, {
    title: 'Dobar Komšija',
    body: 'Probno obaveštenje radi. Podsetnik za usluge stiže dan ranije u 18 h.',
    tag: 'probno',
    url: '/podesavanja',
  })
  return { status: sent > 0 ? 'sent' : 'failed', sent }
}
