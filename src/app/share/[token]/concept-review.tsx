import type { ConceptReviewItem } from '@/lib/concept-review'
import { Card } from './share-components'
import { T } from './share-tokens'

export function ConceptReviewCard({ items }: { items: readonly ConceptReviewItem[] }) {
  if (items.length === 0) return null
  return <Card title="복습할 세부 내용" aside="최근 시험">
    <p className="mb-4 text-[12px] leading-relaxed" style={{ color: T.muted }}>오답에 관련된 내용을 골랐어요. 아래 순서로 확인해 보세요.</p>
    <ul className="space-y-5">
      {items.map(item => <li key={item.conceptId}>
        <h3 className="text-[15px] font-extrabold leading-relaxed" style={{ color: T.ink }}>{item.label}</h3>
        <p className="mt-1 text-[12px] tabular-nums" style={{ color: T.muted }}>이 내용 관련 {item.total}문항 중 {item.wrong}문항에서 오답</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed" style={{ color: T.body }}>
          {item.reviewSteps.map((step, index) => <li key={index} className="pl-1">{step}</li>)}
        </ol>
      </li>)}
    </ul>
    <p className="mt-4 text-[11px] leading-relaxed" style={{ color: T.muted }}>문항 결과를 바탕으로 추천한 복습 내용이에요. 틀린 이유는 풀이 과정에서 함께 확인해 보세요.</p>
  </Card>
}
