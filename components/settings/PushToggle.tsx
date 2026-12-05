'use client'

import { useOffline } from 'next/offline'
import { useEffect, useState, useTransition } from 'react'

import { sendTestPushAction, subscribePushAction, unsubscribePushAction } from '@/app/actions/push'
import { Button } from '@/components/ui/Button'
import { Icon, Spinner } from '@/components/ui/icons'
import { callAction, OFFLINE_MESSAGE } from '@/lib/call-action'

// Obaveštenja (Web Push): podsetnik dan pre svake jednokratne usluge.
// Pretplata pripada pregledaču na ovom uređaju; server je čuva u push_subscriptions.

type PushState =
  | 'loading'
  | 'unsupported'
  | 'ios-install'
  | 'no-worker'
  | 'not-configured'
  | 'blocked'
  | 'off'
  | 'on'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''

/** VAPID ključ iz base64url teksta u bajtove (za pushManager.subscribe). */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index)
  return bytes
}

function isIos() {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

async function currentRegistration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? null
}

function subscriptionInput(subscription: PushSubscription) {
  const json = subscription.toJSON()
  return { endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } }
}

async function detectState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIos() ? 'ios-install' : 'unsupported'
  }
  if (!VAPID_PUBLIC_KEY) return 'not-configured'
  const registration = await currentRegistration()
  if (!registration) return 'no-worker'
  if (Notification.permission === 'denied') return 'blocked'
  const subscription = await registration.pushManager.getSubscription()
  return subscription && Notification.permission === 'granted' ? 'on' : 'off'
}

export function PushToggle() {
  const [state, setState] = useState<PushState>('loading')
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const offline = useOffline()

  useEffect(() => {
    let cancelled = false
    detectState().then(async (next) => {
      if (cancelled) return
      setState(next)
      // Pretplata postoji na uređaju: osveži je i na serveru (npr. posle nove prijave).
      if (next === 'on' && navigator.onLine) {
        const subscription = await (await currentRegistration())?.pushManager.getSubscription()
        if (subscription) {
          await callAction(() => subscribePushAction(subscriptionInput(subscription), navigator.userAgent), null)
        }
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const enable = () =>
    startTransition(async () => {
      setMessage(null)
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off')
        return
      }
      const registration = await currentRegistration()
      if (!registration) {
        setState('no-worker')
        return
      }
      let subscription: PushSubscription
      try {
        subscription =
          (await registration.pushManager.getSubscription()) ??
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
          }))
      } catch (error) {
        console.error('Push pretplata:', error)
        setMessage({ tone: 'error', text: 'Pregledač nije dozvolio obaveštenja. Pokušaj ponovo.' })
        return
      }
      const result = await callAction(
        () => subscribePushAction(subscriptionInput(subscription), navigator.userAgent),
        { ok: false as const, message: OFFLINE_MESSAGE },
      )
      if (!result.ok) {
        await subscription.unsubscribe().catch(() => undefined)
        setMessage({ tone: 'error', text: result.message })
        return
      }
      setState('on')
      setMessage({ tone: 'ok', text: 'Obaveštenja su uključena. Probaj dugme „Pošalji probno“.' })
    })

  const disable = () =>
    startTransition(async () => {
      setMessage(null)
      const subscription = await (await currentRegistration())?.pushManager.getSubscription()
      if (subscription) {
        const result = await callAction(() => unsubscribePushAction(subscription.endpoint), {
          ok: false as const,
          message: OFFLINE_MESSAGE,
        })
        if (!result.ok) {
          setMessage({ tone: 'error', text: result.message })
          return
        }
        await subscription.unsubscribe().catch(() => undefined)
      }
      setState('off')
      setMessage({ tone: 'ok', text: 'Obaveštenja su isključena na ovom uređaju.' })
    })

  const sendTest = () =>
    startTransition(async () => {
      setMessage(null)
      const result = await callAction(sendTestPushAction, { ok: false as const, message: OFFLINE_MESSAGE })
      setMessage(
        result.ok
          ? { tone: 'ok', text: 'Poslato. Obaveštenje bi trebalo da stigne za nekoliko sekundi.' }
          : { tone: 'error', text: result.message },
      )
    })

  return (
    <div className="flex flex-col gap-3">
      <StateText state={state} />

      {state === 'off' || state === 'on' ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {state === 'off' ? (
            <Button variant="primary" onClick={enable} disabled={pending || offline}>
              {pending ? <Spinner /> : <Icon name="bell" className="size-4" />}
              Uključi obaveštenja
            </Button>
          ) : (
            <>
              <Button variant="primary" onClick={sendTest} disabled={pending || offline}>
                {pending ? <Spinner /> : <Icon name="bell" className="size-4" />}
                Pošalji probno
              </Button>
              <Button variant="secondary" onClick={disable} disabled={pending || offline}>
                <Icon name="bellOff" className="size-4" />
                Isključi
              </Button>
            </>
          )}
        </div>
      ) : null}

      {offline && (state === 'off' || state === 'on') ? (
        <p className="text-sm text-muted">Promena obaveštenja traži internet.</p>
      ) : null}

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={
            message.tone === 'error'
              ? 'rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200'
              : 'rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200'
          }
        >
          {message.text}
        </p>
      ) : null}
    </div>
  )
}

function StateText({ state }: { state: PushState }) {
  switch (state) {
    case 'loading':
      return <p className="h-5 text-sm text-muted">Proveravam…</p>
    case 'on':
      return (
        <p className="flex items-center gap-2 text-sm">
          <Icon name="check" className="size-4 text-emerald-600 dark:text-emerald-400" />
          Uključeno na ovom uređaju.
        </p>
      )
    case 'off':
      return <p className="text-sm text-muted">Isključeno na ovom uređaju.</p>
    case 'blocked':
      return (
        <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
          <p className="font-medium">Obaveštenja su blokirana u pregledaču.</p>
          <p className="mt-1">
            U Chrome-u: dodirni katanac (ili ikonicu podešavanja) levo od adrese → „Dozvole“ → „Obaveštenja“ →
            „Dozvoli“. Zatim osveži stranicu. U instaliranoj aplikaciji: Podešavanja telefona → Aplikacije → Dobar
            Komšija → Obaveštenja.
          </p>
        </div>
      )
    case 'ios-install':
      return (
        <p className="text-sm text-muted">
          Na iPhone-u obaveštenja rade samo u instaliranoj aplikaciji: prvo je dodaj na početni ekran (deo
          „Instalacija“ iznad), pa otvori odatle i vrati se ovde.
        </p>
      )
    case 'no-worker':
      return (
        <p className="text-sm text-muted">
          Obaveštenja rade u objavljenoj verziji aplikacije (na internetu), a ne u probnom pokretanju na računaru.
        </p>
      )
    case 'not-configured':
      return <p className="text-sm text-muted">Obaveštenja još nisu podešena na serveru (nedostaje VAPID ključ).</p>
    default:
      return <p className="text-sm text-muted">Ovaj pregledač ne podržava obaveštenja.</p>
  }
}
