'use client'

import { useSyncExternalStore } from 'react'

import { buttonClasses } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'
import { getServerNavApp, readNavApp, subscribeToNavApp } from '@/lib/preferences/nav-app'
import { NAV_APP_LABELS, navigationUrl } from '@/lib/route/navigation-links'

type NavigateButtonProps = {
  name: string
  latitude: number | null
  longitude: number | null
  address: string
  settlement: string
  className?: string
}

/** Otvara navigaciju u aplikaciji izabranoj u Podešavanjima (Google Maps ili Waze). */
export function NavigateButton({ name, latitude, longitude, address, settlement, className }: NavigateButtonProps) {
  const app = useSyncExternalStore(subscribeToNavApp, readNavApp, getServerNavApp)
  const href = navigationUrl(app, { latitude, longitude, address, settlement })

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={`Navigacija do: ${name} (${NAV_APP_LABELS[app]})`}
      title={`Otvori u aplikaciji ${NAV_APP_LABELS[app]}`}
      className={buttonClasses({ variant: 'secondary', className })}
    >
      <Icon name="navigation" className="size-4" />
      Navigacija
    </a>
  )
}
