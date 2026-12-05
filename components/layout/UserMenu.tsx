import { Skeleton } from '@/components/ui/Skeleton'
import { getCurrentUser } from '@/lib/dal'
import { LogoutButton } from './LogoutButton'

/** Email i Odjava. Čita sesiju, pa mora da bude unutar <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser()
  if (!user) return null

  return (
    <div className="flex items-center justify-between gap-2">
      <p className="min-w-0 truncate pl-1 text-sm text-muted" title={user.email ?? undefined}>
        {user.email ?? 'Prijavljen korisnik'}
      </p>
      <LogoutButton className="-mr-1 shrink-0" />
    </div>
  )
}

export function UserMenuSkeleton() {
  return (
    <div className="flex h-11 items-center justify-between gap-2">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-8 w-20" />
    </div>
  )
}
