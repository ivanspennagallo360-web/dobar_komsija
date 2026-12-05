'use client'

import { useLayoutEffect } from 'react'

import { applyTheme, subscribeToTheme, watchSystemTheme } from '@/lib/theme'

/**
 * Na svim stranicama (i na prijavi):
 * - ponovo primenjuje temu posle hidratacije (u dev režimu Strict Mode briše klasu sa <html>)
 * - prati promenu teme operativnog sistema kad je izabrano „Sistem“
 * - prati promenu teme u drugom tabu
 */
export function ThemeWatcher() {
  useLayoutEffect(() => {
    const sync = () => applyTheme()
    sync()
    const stopSystem = watchSystemTheme(sync)
    const stopStorage = subscribeToTheme(sync)
    return () => {
      stopSystem()
      stopStorage()
    }
  }, [])

  return null
}
