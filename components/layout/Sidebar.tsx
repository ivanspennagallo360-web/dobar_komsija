import Link from 'next/link'
import { Suspense } from 'react'

import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { Icon } from '@/components/ui/icons'
import { NAV_ITEMS } from '@/lib/navigation'
import { NavLink, StaticNavLink } from './NavLink'
import { UserMenu, UserMenuSkeleton } from './UserMenu'

export function Brand() {
  return (
    <Link
      href="/"
      className="flex min-h-11 items-center gap-2.5 rounded-lg px-1 font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-brand-500"
    >
      <span className="grid size-9 place-items-center rounded-xl bg-brand-700 text-white dark:bg-brand-400 dark:text-brand-950">
        <Icon name="recycle" className="size-5" />
      </span>
      <span className="text-[1.05rem]">Dobar Komšija</span>
    </Link>
  )
}

/** Sadržaj menija: isti za stalni meni na računaru i za fioku na telefonu. */
export function SidebarContent() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 pt-4 pb-2">
        <Brand />
      </div>

      <nav aria-label="Glavni meni" className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <ul className="flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const icon = <Icon name={item.icon} className="size-5 shrink-0" />
            return (
              <li key={item.href}>
                {item.ready ? (
                  <Suspense fallback={<StaticNavLink href={item.href} label={item.label} icon={icon} />}>
                    <NavLink href={item.href} label={item.label} icon={icon} />
                  </Suspense>
                ) : (
                  <span
                    aria-disabled="true"
                    className="flex min-h-11 cursor-not-allowed items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted opacity-60"
                  >
                    {icon}
                    <span className="truncate">{item.label}</span>
                    <span className="ml-auto rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase">
                      Uskoro
                    </span>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="flex flex-col gap-3 border-t border-border px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ThemeToggle size="sm" />
        <Suspense fallback={<UserMenuSkeleton />}>
          <UserMenu />
        </Suspense>
      </div>
    </div>
  )
}

/** Stalni meni na računaru (≥1024px), fiksna kolona od 260px. */
export function Sidebar() {
  return (
    <aside className="hidden w-[260px] shrink-0 border-r border-border bg-surface lg:flex lg:flex-col">
      <SidebarContent />
    </aside>
  )
}
