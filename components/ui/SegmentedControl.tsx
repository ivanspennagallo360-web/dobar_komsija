'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

export type SegmentOption<T extends string> = {
  value: T
  label: ReactNode
  icon?: ReactNode
}

type SegmentedControlProps<T extends string> = {
  /** Ime radio grupe; ako je zadato, vrednost ide u formu. */
  name: string
  label: string
  value: T
  options: ReadonlyArray<SegmentOption<T>>
  onChange: (value: T) => void
  className?: string
  size?: 'sm' | 'md'
}

/** Izbor jedne od nekoliko opcija (radio grupa koja izgleda kao segmentirana dugmad). */
export function SegmentedControl<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
  className,
  size = 'md',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex w-full gap-1 rounded-xl bg-surface-muted p-1', className)}
    >
      {options.map((option) => {
        const checked = option.value === value
        return (
          <label
            key={option.value}
            className={cn(
              'flex min-w-0 flex-1 cursor-pointer select-none items-center justify-center gap-1.5 rounded-lg px-2 text-center font-medium transition-colors',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-brand-500',
              size === 'md' ? 'min-h-10 text-sm' : 'min-h-9 text-xs sm:text-sm',
              checked
                ? 'bg-surface text-foreground shadow-sm ring-1 ring-border'
                : 'text-muted hover:text-foreground',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.icon}
            <span className="truncate">{option.label}</span>
          </label>
        )
      })}
    </div>
  )
}
