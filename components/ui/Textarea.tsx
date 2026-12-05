import type { ComponentProps } from 'react'

import { cn } from '@/lib/cn'
import { fieldControlClasses } from './Input'

export function Textarea({ className, rows = 3, ...props }: ComponentProps<'textarea'>) {
  return <textarea rows={rows} className={cn(fieldControlClasses, 'py-2.5', className)} {...props} />
}
