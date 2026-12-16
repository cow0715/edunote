import type { ConceptReviewItem } from '@/lib/concept-review'
import { Card } from './share-components'
import { T } from './share-tokens'

export function ConceptReviewCard({ items }: { items: readonly ConceptReviewItem[] }) {
  if (items.length === 0) return null
  return <Card title="오답 복습" aside="최근 시험">
    <ul className="space-y-5">
      {items.map(item => <li key={item.conceptId}>
        <h3 className="text-[15px] font-extrabold leading-relaxed" style={{ color: T.ink }}>{item.label}</h3>
        <p className="mt-1 text-[12px] tabular-nums" style={{ color: T.muted }}>{item.total}문항 중 오답 {item.wrong}문항</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed" style={{ color: T.body }}>
          {item.reviewSteps.map((step, index) => <li key={index} className="pl-1">{step}</li>)}
        </ol>
      </li>)}
    </ul>
  </Card>
}
