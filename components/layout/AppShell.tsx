import { Suspense, type ReactNode } from 'react'

import { OfflineBanner } from '@/components/offline/OfflineBanner'
import { OutboxSync } from '@/components/offline/OutboxSync'
import { MobileHeader, MobileHeaderFallback } from './MobileHeader'
import { Sidebar, SidebarContent } from './Sidebar'

/**
 * Okvir aplikacije: na računaru stalni meni levo, na telefonu traka sa ☰ i fioka.
 * Meni i okvir su u statičnom shell-u; sesija se čita samo u UserMenu (iza Suspense).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<MobileHeaderFallback />}>
          <MobileHeader>
            <SidebarContent />
          </MobileHeader>
        </Suspense>
        <OfflineBanner />
        <main className="relative min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
      <OutboxSync />
    </div>
  )
}
