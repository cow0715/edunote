import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Keep native option semantics, form submission, refs and the mobile picker.
export function NativeSelect({className,...props}:ComponentProps<'select'>) {
  return <select data-slot="native-select" className={cn('min-w-0 max-w-full min-h-11 rounded-[14px] bg-[var(--share-box-on-card)] px-3 text-sm text-foreground transition-colors disabled:opacity-50',className)} {...props}/>
}
