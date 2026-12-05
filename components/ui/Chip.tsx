'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

type ChipProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
  /** Ako je zadato, čip je checkbox u formi. */
  name?: string
  value?: string
  type?: 'checkbox' | 'radio'
  className?: string
}

/** Čip koji se uključuje i isključuje (dani u nedelji, filteri). */
export function Chip({
  checked,
  onChange,
  children,
  name,
  value,
  type = 'checkbox',
  className,
}: ChipProps) {
  return (
    <label
      className={cn(
        'inline-flex min-h-11 cursor-pointer select-none items-center justify-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors',
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500',
        checked
          ? 'border-brand-700 bg-brand-700 text-white dark:border-brand-400 dark:bg-brand-400 dark:text-brand-950'
          : 'border-border bg-surface text-foreground hover:bg-surface-muted',
        className,
      )}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      {children}
    </label>
  )
}
