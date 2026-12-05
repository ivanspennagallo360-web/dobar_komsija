'use client'

import { useId, useSyncExternalStore } from 'react'

import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl'
import { Icon } from '@/components/ui/icons'
import {
  DEFAULT_THEME,
  readThemePreference,
  setThemePreference,
  subscribeToTheme,
  type ThemePreference,
} from '@/lib/theme'

const OPTIONS: ReadonlyArray<SegmentOption<ThemePreference>> = [
  { value: 'light', label: 'Svetla', icon: <Icon name="sun" className="size-4 shrink-0" /> },
  { value: 'dark', label: 'Tamna', icon: <Icon name="moon" className="size-4 shrink-0" /> },
  { value: 'system', label: 'Sistem', icon: <Icon name="monitor" className="size-4 shrink-0" /> },
]

const getServerSnapshot = () => DEFAULT_THEME

export function ThemeToggle({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const preference = useSyncExternalStore(subscribeToTheme, readThemePreference, getServerSnapshot)
  // Toggle postoji na više mesta (meni, fioka, Podešavanja): svaka radio grupa ima svoje ime.
  const name = useId()

  return (
    <SegmentedControl
      name={name}
      label="Tema"
      size={size}
      value={preference}
      options={OPTIONS}
      onChange={setThemePreference}
    />
  )
}
