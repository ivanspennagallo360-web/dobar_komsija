'use client'

import { useId, useSyncExternalStore } from 'react'

import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl'
import { Icon } from '@/components/ui/icons'
import { getServerNavApp, readNavApp, setNavApp, subscribeToNavApp } from '@/lib/preferences/nav-app'
import { NAV_APP_LABELS, type NavApp } from '@/lib/route/navigation-links'

const OPTIONS: ReadonlyArray<SegmentOption<NavApp>> = [
  { value: 'google', label: NAV_APP_LABELS.google, icon: <Icon name="map" className="size-4 shrink-0" /> },
  { value: 'waze', label: NAV_APP_LABELS.waze, icon: <Icon name="navigation" className="size-4 shrink-0" /> },
]

/** Aplikacija koja se otvara na dugme „Navigacija“; pamti se na ovom uređaju. */
export function NavAppToggle() {
  const app = useSyncExternalStore(subscribeToNavApp, readNavApp, getServerNavApp)
  const name = useId()

  return <SegmentedControl name={name} label="Aplikacija za navigaciju" value={app} options={OPTIONS} onChange={setNavApp} />
}
