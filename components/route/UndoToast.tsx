'use client'

import { useCallback, useEffect, useState, type CSSProperties } from 'react'

import { Icon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'

export type ToastMessage = {
  id: number
  tone: 'success' | 'error' | 'info'
  message: string
  /** „Poništi“ (npr. vraća status na čekanje). */
  onUndo?: () => void
}

const DURATION_MS = { success: 5000, info: 4000, error: 7000 } as const

let toastCounter = 0

/** Jedna poruka u isto vreme; nova zamenjuje staru. */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const show = useCallback((next: Omit<ToastMessage, 'id'>) => {
    toastCounter += 1
    setToast({ ...next, id: toastCounter })
  }, [])
  const dismiss = useCallback(() => setToast(null), [])
  return { toast, show, dismiss }
}

type UndoToastProps = {
  toast: ToastMessage | null
  onDismiss: () => void
  className?: string
  style?: CSSProperties
}

/** Kratka poruka pri dnu ekrana, sa „Poništi“ (5 s) kad je promena povratna. */
export function UndoToast({ toast, onDismiss, className, style }: UndoToastProps) {
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(onDismiss, DURATION_MS[toast.tone])
    return () => window.clearTimeout(timer)
  }, [toast, onDismiss])

  return (
    <div
      aria-live="polite"
      className={cn('pointer-events-none z-[1100] flex justify-center', className)}
      style={style}
    >
      {toast ? (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl py-2 pr-2 pl-4 text-sm shadow-lg',
            toast.tone === 'error'
              ? 'bg-red-600 text-white dark:bg-red-500'
              : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900',
          )}
        >
          <Icon
            name={toast.tone === 'error' ? 'alert' : toast.tone === 'success' ? 'check' : 'route'}
            className="size-4 shrink-0"
          />
          <p className="min-w-0 flex-1 py-1.5">{toast.message}</p>
          {toast.onUndo ? (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.()
                onDismiss()
              }}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 font-semibold text-brand-300 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-brand-300 dark:text-brand-700 dark:hover:bg-black/5 dark:focus-visible:outline-brand-700"
            >
              <Icon name="undo" className="size-4" />
              Poništi
            </button>
          ) : null}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Zatvori poruku"
            className="grid size-10 shrink-0 place-items-center rounded-lg opacity-80 transition-colors hover:bg-white/10 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-current dark:hover:bg-black/5"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
