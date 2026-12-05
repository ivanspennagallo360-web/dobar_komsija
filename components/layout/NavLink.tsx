'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

type NavLinkProps = {
  href: string
  label: string
  icon: ReactNode
}

export function isActivePath(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
}

export function navLinkClasses(active: boolean) {
  return cn(
    'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
    active
      ? 'bg-brand-50 text-brand-800 dark:bg-brand-400/15 dark:text-brand-200'
      : 'text-foreground hover:bg-surface-muted',
  )
}

/** Link u meniju; aktivna stavka se označava preko usePathname. */
export function NavLink({ href, label, icon }: NavLinkProps) {
  const pathname = usePathname()
  const active = isActivePath(pathname, href)

  return (
    <Link href={href} aria-current={active ? 'page' : undefined} className={navLinkClasses(active)}>
      {icon}
      <span className="truncate">{label}</span>
    </Link>
  )
}

/** Isti link bez oznake aktivne stavke (fallback dok se putanja ne zna). */
export function StaticNavLink({ href, label, icon }: NavLinkProps) {
  return (
    <Link href={href} className={navLinkClasses(false)}>
      {icon}
      <span className="truncate">{label}</span>
    </Link>
  )
}
