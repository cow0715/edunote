import type { ReactNode } from 'react'

export function RecordEmpty({title, children, action}:{
  title:string; children:ReactNode; action?:ReactNode
}) {
  return <section className="learner-surface min-w-0 break-keep [overflow-wrap:anywhere]">
    <h2 className="text-[18px] font-bold leading-snug">{title}</h2>
    <p className="mt-2 text-[15px] leading-relaxed text-[var(--share-body2)]">{children}</p>
    {action}
  </section>
}
