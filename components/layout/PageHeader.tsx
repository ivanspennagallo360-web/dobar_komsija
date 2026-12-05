import Link from 'next/link'
import type { ReactNode } from 'react'

import { Icon } from '@/components/ui/icons'

type PageHeaderProps = {
  title: ReactNode
  description?: ReactNode
  back?: { href: string; label: string }
  actions?: ReactNode
}

export function PageHeader({ title, description, back, actions }: PageHeaderProps) {
  return (
    <header className="mb-5 flex flex-col gap-3">
      {back ? (
        <Link
          href={back.href}
          className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Icon name="chevronLeft" className="size-4" />
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{title}</h1>
          {description ? <div className="mt-1 text-sm text-muted">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </header>
  )
}

/** Uobičajen okvir sadržaja stranice. */
export function PageContainer({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={`mx-auto w-full px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 lg:pt-8 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}
    >
      {children}
    </div>
  )
}
