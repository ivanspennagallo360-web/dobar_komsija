'use client'

import { useEffect, useRef, type ReactNode } from 'react'

import { Icon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'

type MobileNavProps = {
  open: boolean
  onClose: () => void
  children: ReactNode
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Tab i Shift+Tab kruže unutar fioke (aria-modal), umesto da odu na stranicu ispod. */
function trapFocus(event: KeyboardEvent, panel: HTMLElement) {
  const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.getClientRects().length > 0,
  )
  if (focusable.length === 0) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  const outside = !panel.contains(active) || active === panel

  if (event.shiftKey && (active === first || outside)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault()
    first.focus()
  }
}

/** Fioka koja klizi sleva, sa providnim slojem preko ekrana (samo < lg). */
export function MobileNav({ open, onClose, children }: MobileNavProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    panelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'Tab' && panelRef.current) trapFocus(event, panelRef.current)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  return (
    <div className={cn('fixed inset-0 z-50 lg:hidden', !open && 'pointer-events-none')} inert={!open}>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          'absolute inset-0 bg-black/45 transition-opacity duration-200',
          open ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div
        id="mobilni-meni"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Meni"
        tabIndex={-1}
        onClick={(event) => {
          // Klik na bilo koji link u fioci je zatvara (i kad je to trenutna stranica).
          if ((event.target as HTMLElement).closest('a[href]')) onClose()
        }}
        className={cn(
          'absolute inset-y-0 left-0 flex w-[min(86vw,300px)] flex-col bg-surface pt-[env(safe-area-inset-top)] shadow-2xl outline-none',
          'transition-transform duration-200 ease-out',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Zatvori meni"
          className="absolute top-[calc(env(safe-area-inset-top)+0.5rem)] right-2 z-10 grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Icon name="close" />
        </button>
        {children}
      </div>
    </div>
  )
}
