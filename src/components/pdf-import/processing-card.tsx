import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

export function ProcessingCard({ title, kind, status, attention, progress, actions, children, details }: {
  title: string
  kind: string
  status: string
  attention?: boolean
  progress?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  details?: ReactNode
}) {
  return (
    <article className="min-w-0 space-y-3 rounded-[20px] bg-card p-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5 sm:flex-1 sm:basis-48">
          <p className="text-xs font-medium text-muted-foreground">{kind}</p>
          <h3 className="break-words font-semibold leading-snug">{title}</h3>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className={`rounded-full px-2.5 py-1 font-semibold ${attention ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'}`}>{status}</span>
            {progress}
          </p>
        </div>
        {actions && <div className="flex flex-wrap gap-2 empty:hidden">{actions}</div>}
      </div>
      {children}
      {details && <div className="border-t">{details}</div>}
    </article>
  )
}

export function ProcessingDetails({ label, attention, children }: { label: string; attention?: boolean; children: ReactNode }) {
  return (
    <details className="group/processing text-xs text-muted-foreground">
      <summary className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl py-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden ${attention ? 'text-destructive' : ''}`}>
        {label}
        <ChevronDown className="size-4 shrink-0 group-open/processing:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-1 pb-2 leading-relaxed">{children}</div>
    </details>
  )
}
