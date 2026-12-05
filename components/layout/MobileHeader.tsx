'use client'

import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { Icon } from '@/components/ui/icons'
import { NAV_ITEMS } from '@/lib/navigation'
import { setMobileMenuOpen } from '@/lib/ui/mobile-menu'
import { MobileNav } from './MobileNav'
import { isActivePath } from './NavLink'

const menuButtonClasses =
  'grid size-11 place-items-center rounded-lg text-foreground hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-500'

function sectionTitle(pathname: string) {
  const item = NAV_ITEMS.find((navItem) => navItem.ready && isActivePath(pathname, navItem.href))
  return item && item.href !== '/' ? item.label : 'Dobar Komšija'
}

/** Traka od 56px sa ☰ i nazivom; fioka se zatvara na promenu rute, ESC i klik na sloj. */
export function MobileHeader({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  // Fioka je otvorena samo na putanji na kojoj je otvorena: promena rute je zatvara.
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const open = openedAt === pathname
  const buttonRef = useRef<HTMLButtonElement>(null)

  // Mapa sakriva donji panel dok je fioka otvorena.
  useEffect(() => {
    setMobileMenuOpen(open)
    return () => setMobileMenuOpen(false)
  }, [open])

  const close = useCallback(() => {
    setOpenedAt(null)
    buttonRef.current?.focus()
  }, [])

  return (
    <>
      <header className="shrink-0 border-b border-border bg-surface pt-[env(safe-area-inset-top)] lg:hidden">
        <div className="flex h-14 items-center gap-1 px-2">
          <button
            ref={buttonRef}
            type="button"
            aria-label="Otvori meni"
            aria-expanded={open}
            aria-controls="mobilni-meni"
            onClick={() => setOpenedAt(pathname)}
            className={menuButtonClasses}
          >
            <Icon name="menu" />
          </button>
          <span className="truncate text-base font-semibold">{sectionTitle(pathname)}</span>
        </div>
      </header>
      <MobileNav open={open} onClose={close}>
        {children}
      </MobileNav>
    </>
  )
}

/** Ista traka dok se putanja ne zna (statični shell). */
export function MobileHeaderFallback() {
  return (
    <header className="shrink-0 border-b border-border bg-surface pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="flex h-14 items-center gap-1 px-2">
        <button type="button" aria-label="Otvori meni" disabled className={menuButtonClasses}>
          <Icon name="menu" />
        </button>
        <span className="truncate text-base font-semibold">Dobar Komšija</span>
      </div>
    </header>
  )
}
