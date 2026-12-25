import { LoaderCircle } from 'lucide-react'

export function WriteStatus({children}: {children: string}) {
  return <span role="status" className="inline-flex items-center justify-center gap-2 align-middle">
    <LoaderCircle aria-hidden className="size-4 shrink-0 motion-safe:animate-spin"/>{children}
  </span>
}
