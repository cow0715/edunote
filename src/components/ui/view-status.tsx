import type { ComponentProps } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

export function ViewStatus({loading=false,children,className,...props}:ComponentProps<'p'>&{loading?:boolean}) {
  return <p role="status" data-slot="view-status" className={cn('px-4 py-9 text-center text-[15px] leading-relaxed text-muted-foreground',className)} {...props}>
    {loading&&<LoaderCircle aria-hidden className="mr-2 inline size-5 text-[var(--share-blue-deep)] motion-safe:animate-spin"/>}
    {children}
  </p>
}
