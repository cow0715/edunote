'use client'

import { createContext, useContext, type ComponentProps } from 'react'
import Link from 'next/link'

// Only the in-memory walkthrough supplies a destination mapper. Production
// links keep Next navigation, prefetch and intercepted-route behavior.
export const LearningNavigation = createContext<{
  resolve: (href: string) => string
  close: () => void
} | null>(null)

type Props = Omit<ComponentProps<typeof Link>, 'href'> & { href: string }
export function LearningLink(props: Props) {
  const local = useContext(LearningNavigation)
  if (!local) return <Link {...props}/>
  return <a href={local.resolve(props.href)} className={props.className}
    aria-label={props['aria-label']}>{props.children}</a>
}
