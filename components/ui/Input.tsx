import type { InputHTMLAttributes } from 'react'

import { cn } from '@/lib/cn'

// 16px tekst: iOS ne zumira stranicu kad se polje fokusira.
export const fieldControlClasses = cn(
  'w-full rounded-lg border border-border bg-surface px-3 text-base text-foreground shadow-xs',
  'placeholder:text-muted/80',
  'focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-500/25',
  'aria-invalid:border-danger aria-invalid:focus:ring-danger/20',
  'disabled:cursor-not-allowed disabled:opacity-60',
)

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldControlClasses, 'h-11', className)} {...props} />
}
