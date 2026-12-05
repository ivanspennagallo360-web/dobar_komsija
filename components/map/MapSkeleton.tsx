import { Icon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'

export function MapSkeleton({ className, label = 'Učitavam mapu…' }: { className?: string; label?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'grid h-full w-full place-items-center bg-surface-muted text-sm text-muted',
        className,
      )}
    >
      <span className="flex animate-pulse items-center gap-2">
        <Icon name="map" className="size-5" />
        {label}
      </span>
    </div>
  )
}
