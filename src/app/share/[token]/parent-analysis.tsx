'use client'
import { ActionControl } from '@/components/ui/interaction'

import { ArrowRight } from 'lucide-react'
import type { ShareAnalysisSummary, AnalysisType } from '@/lib/share-analysis'
import { buildConceptReview } from '@/lib/concept-review'
import { describeResultEvidence } from '@/lib/share-evidence'
import { wrongRateScore } from '@/lib/wrong-rate'
import { Card } from './share-components'
import { ConceptReviewCard } from './concept-review'
import { PRESS, T } from './share-tokens'
import type { Week, StudentAnswer } from './share-types'
import { getWeekLabel } from './share-utils'

export function ParentAnalysis({ summary, weeks, answers, onTagClick, onOpenWrongNote }: {
  summary: ShareAnalysisSummary
  weeks: Week[]
  answers: StudentAnswer[]
  onTagClick: (id: string, name: string, weekId?: string) => void
  onOpenWrongNote: () => void
}) {
  const conceptReview = buildConceptReview(answers, weeks)
  const answeredWeeks = new Set(answers.filter(answer => answer.exam_question?.exam_type === 'reading').map(answer => answer.exam_question!.week_id))
  const latestWeek = [...weeks].filter(week => answeredWeeks.has(week.id)).sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? '') || a.week_number - b.week_number).at(-1)
  const latestAnswers = answers.filter(answer => answer.exam_question?.exam_type === 'reading' && answer.exam_question.week_id === latestWeek?.id)
  const latestWrong = latestAnswers.filter(answer => !answer.is_correct).length
  const focus = summary.types.map(type => ({ type, point: type.points.find(point => point.weekId === latestWeek?.id) }))
    .filter((item): item is { type: AnalysisType; point: AnalysisType['points'][number] } => !!item.point && item.point.correct < item.point.total)
    .sort((a, b) => wrongRateScore(b.point.total - b.point.correct, b.point.total) - wrongRateScore(a.point.total - a.point.correct, a.point.total) || b.point.total - b.point.correct - (a.point.total - a.point.correct))[0]
  const review = [...summary.types].filter(type => type.wrongAppearances >= 2 && type.id !== focus?.type.id).sort((a, b) =>
    wrongRateScore(b.wrong, b.total) - wrongRateScore(a.wrong, a.total) || b.wrong - a.wrong).slice(0, 3)
  const correct = summary.readingCount - summary.wrongCount
  return <div className="space-y-3">
    <section aria-label="학습 결과와 복습 안내" className="px-1.5 pt-3 pb-2">
      <p className="text-[12px]" style={{ color: T.muted }}>최근 시험{latestWeek?.start_date ? ` · ${latestWeek.start_date.slice(5).replace('-', '.')}` : ''}</p>
      <h1 className="mt-3 text-[23px] font-bold leading-[1.32] tracking-[-0.025em]">
        {focus ? <>이번에는 {focus.type.name} 문제를<br />먼저 복습하면 좋겠어요.</> : latestAnswers.length ? latestWrong ? '이번 시험의 오답을\n함께 살펴봐요.' : '최근 시험은\n모두 맞혔어요.' : '아직 시험 기록이 없어요.'}
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed" style={{ color: T.muted }}>{focus ? `최근 시험의 ${focus.type.name} ${focus.point.total}문항 중 ${focus.point.total - focus.point.correct}문항에서 오답이 있었어요.` : latestAnswers.length ? `최근 시험 ${latestAnswers.length}문항 중 ${latestAnswers.length - latestWrong}문항 정답이에요.` : '첫 시험부터 결과와 복습할 내용을 보여드려요.'}</p>
      {focus && <p className="mt-2 text-[12px] leading-relaxed" style={{ color: T.body }}>{typeExplanation(focus.type.name)}</p>}
      {(focus || summary.wrongCount > 0) && <ActionControl treatment="surface" type="button" onClick={() => focus ? onTagClick(focus.type.id, focus.type.name, latestWeek!.id) : onOpenWrongNote()} className={`${PRESS} mt-4 flex min-h-12 w-full items-center justify-between rounded-[14px] px-4 text-[14px] font-bold`} style={{ background: T.control, color: T.onControl }}>{focus ? `최근 ${focus.type.name} 오답 ${focus.point.total - focus.point.correct}문항 보기` : '선택 기간 오답 확인하기'} <ArrowRight size={18} aria-hidden /></ActionControl>}
    </section>
    <ConceptReviewCard items={conceptReview.items} />
    {review.length > 0 && <Card title="여러 시험에서 반복된 내용" aside="선택 기간">
      <ul className="divide-y" style={{ borderColor: T.line }}>{review.map(type => <EvidenceRow key={type.id} type={type} weeks={weeks} onTagClick={onTagClick} />)}</ul>
      <p className="mt-3 text-[13px] leading-relaxed" style={{ color: T.muted }}>복습 순서는 문항 수를 고려한 오답 비율을 참고해요. 같은 문제가 여러 유형에 포함될 수 있어요.</p>
    </Card>}
    <details className="px-1.5 text-[12px]" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-3`}>선택 기간 전체 결과 · 시험 {summary.weekCount}회</summary><p className="py-2 text-[14px] tabular-nums" style={{ color: T.ink }}>{summary.readingCount}문항 중 {correct}문항 정답 · 오답 {summary.wrongCount}문항</p><ActionControl type="button" className={`${PRESS} min-h-11 font-semibold`} onClick={onOpenWrongNote}>기간 전체 오답 보기 →</ActionControl></details>
    <p className="px-1.5 text-[13px] leading-relaxed" style={{ color: T.muted }}>시험마다 난도가 달라 점수만으로 실력 변화를 판단하기 어렵습니다.</p>
  </div>
}

function typeExplanation(name: string) {
  if (name.includes('병렬') || name.includes('비교')) return '나란히 쓰인 표현의 형태나 비교 문장이 올바른지 확인하는 문제예요.'
  if (name.includes('어휘')) return '문맥에 맞는 단어나 표현을 고르는 문제예요.'
  if (name.includes('대명사')) return '대명사가 가리키는 대상과 문장 속 쓰임을 확인하는 문제예요.'
  if (name.includes('함의')) return '문장에 직접 드러나지 않은 의미를 찾는 문제예요.'
  if (name.includes('빈칸')) return '앞뒤 문맥을 보고 빈칸에 들어갈 내용을 찾는 문제예요.'
  if (name.includes('내용 일치')) return '글의 내용과 선택지가 같은 뜻인지 확인하는 문제예요.'
  if (name.includes('순서') || name.includes('배열')) return '문장이나 글의 순서를 맞추는 문제예요.'
  if (name.includes('삽입')) return '문맥이 자연스럽게 이어지는 문장 위치를 찾는 문제예요.'
  return '오답 해설에서 정답의 근거를 함께 확인해 주세요.'
}

function EvidenceRow({ type, weeks, onTagClick }: { type: AnalysisType; weeks: Week[]; onTagClick: (id: string, name: string) => void }) {
  const evidence = describeResultEvidence(type)
  return <li className="py-4 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-[15px] font-bold">{type.name}</strong><span className="text-[13px]" style={{ color: T.muted }}>이 기간 {type.wrongAppearances}회에서 오답</span></div>
    <p className="mt-2 text-[14px] tabular-nums">{type.total}문항 중 {type.total - type.wrong}문항 정답</p>
    <p className="mt-1 text-[12px] leading-relaxed" style={{ color: T.muted }}>{evidence.explanation}</p>
    <ActionControl type="button" onClick={() => onTagClick(type.id, type.name)} className={`${PRESS} mt-2 flex min-h-11 items-center gap-2 text-[13px] font-semibold`} style={{ color: T.blue }}>{type.name} 오답 {type.wrong}문항 보기 <ArrowRight size={14} aria-hidden /></ActionControl>
    <details className="text-[13px]" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-2`}>회차별 정답 수 확인</summary><ul className="space-y-2 pt-2">{type.points.map(point => <li key={point.weekId} className="flex justify-between gap-3"><span>{weeks.find(week => week.id === point.weekId) ? getWeekLabel(weeks.find(week => week.id === point.weekId)!) : '출제 회차'}</span><span>{point.correct}/{point.total}문항 정답</span></li>)}</ul></details>
  </li>
}
