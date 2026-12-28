import type { ComponentProps } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

export function ViewStatus({loading=false,children,className,...props}:ComponentProps<'p'>&{loading?:boolean}) {
  return <p role="status" data-slot="view-status" className={cn('py-6 text-center text-sm leading-relaxed text-muted-foreground',className)} {...props}>
    {loading&&<LoaderCircle aria-hidden className="mr-2 inline size-4 motion-safe:animate-spin"/>}
    {children}
  </p>
}
