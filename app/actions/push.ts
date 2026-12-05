'use server'

import { z } from 'zod'

import { requireUser } from '@/lib/dal'
import type { ActionResult } from '@/lib/pickups/types'
import { sendTestPush } from '@/lib/push/send'
import { createClient } from '@/lib/supabase/server'

// Push pretplate pregledača. Upis ide preko save_push_subscription (ista adresa posle
// prijave drugog korisnika prelazi na njega); brisanje preko RLS-a (samo svoje).

const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
})

export type PushSubscriptionInput = z.input<typeof subscriptionSchema>

export async function subscribePushAction(input: PushSubscriptionInput, userAgent: string): Promise<ActionResult> {
  await requireUser()
  const parsed = subscriptionSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Pregledač je poslao neispravnu pretplatu.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
    ...(typeof userAgent === 'string' && userAgent ? { p_user_agent: userAgent.slice(0, 500) } : {}),
  })
  if (error) {
    console.error('save_push_subscription:', error)
    return { ok: false, message: 'Obaveštenja nisu uključena. Pokušaj ponovo.' }
  }
  return { ok: true }
}

export async function unsubscribePushAction(endpoint: string): Promise<ActionResult> {
  await requireUser()
  if (typeof endpoint !== 'string' || endpoint.length > 2000) return { ok: false, message: 'Neispravna pretplata.' }

  const supabase = await createClient()
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
  if (error) {
    console.error('push unsubscribe:', error)
    return { ok: false, message: 'Isključivanje nije uspelo. Pokušaj ponovo.' }
  }
  return { ok: true }
}

export async function sendTestPushAction(): Promise<ActionResult> {
  const user = await requireUser()
  try {
    const result = await sendTestPush(user.id)
    switch (result.status) {
      case 'sent':
        return { ok: true }
      case 'not_configured':
        return { ok: false, message: 'Obaveštenja još nisu podešena na serveru (VAPID ključevi).' }
      case 'nothing_due':
        return { ok: false, message: 'Ovaj uređaj nije prijavljen za obaveštenja. Uključi ih ponovo.' }
      default:
        return { ok: false, message: 'Probno obaveštenje nije poslato. Pokušaj ponovo.' }
    }
  } catch (error) {
    console.error('Probno obaveštenje:', error)
    return { ok: false, message: 'Probno obaveštenje nije poslato. Pokušaj ponovo.' }
  }
}
