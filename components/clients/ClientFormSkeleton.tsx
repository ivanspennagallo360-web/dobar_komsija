import { Skeleton } from '@/components/ui/Skeleton'

export function ClientFormSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Učitavam formu">
      {[160, 180, 140, 200, 340, 160].map((height, index) => (
        <div key={index} className="rounded-2xl border border-border bg-surface p-4 sm:p-5" style={{ height }}>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-4 h-11 w-full" />
        </div>
      ))}
    </div>
  )
}
