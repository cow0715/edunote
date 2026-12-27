import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

type Props = {
  section: { title: string; items: readonly { href: string }[] }
  searching?: boolean
  pathname: string
  children: ReactNode
}

export function NavGroup({ section, pathname, searching, children }: Props) {
  if (searching || section.title !== '문항 / 자료') {
    return <div className="space-y-1 md:space-y-0.5">
      <p className="px-3 pb-1 text-xs font-semibold text-muted-foreground">{section.title}</p>
      {children}
    </div>
  }

  const active = section.items.some(({ href }) => pathname === href || pathname.startsWith(href + '/'))
  return (
    <details key={pathname} open={active} className="group space-y-1 md:space-y-0.5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-muted focus-visible:ring-2 active:bg-muted [&::-webkit-details-marker]:hidden">
        {section.title}
        <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      {children}
    </details>
  )
}
