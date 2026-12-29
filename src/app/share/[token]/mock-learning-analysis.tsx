'use client'
import { ActionControl } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'

import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { buildMockLearningInsight, mockPracticeSteps, type MockLearningSample } from '@/lib/mock-learning-insight'
import { Card } from './share-components'
import { PRESS, T } from './share-tokens'

export function MockLearningAnalysis({ sample }: { sample: MockLearningSample }) {
  const [planOpen, setPlanOpen] = useState(false)
  const insight = buildMockLearningInsight(sample.records)
  const { latest, focus } = insight
  if (!latest) return <ViewStatus className="py-6 text-[13px]" style={{ color: T.muted }}>공개된 모의고사 결과가 아직 없어요.</ViewStatus>
  const maxLost = Math.max(1, ...insight.types.map(type => type.lostPoints))
  return <div className="space-y-4 pb-8 pt-5">
    <section aria-label="모의고사 보완 인사이트" className="px-1.5">
      <p className="text-[12px]" style={{ color: T.muted }}>모의고사 대비 · 고{latest.school_grade ?? '?'} · {latest.exam_date ?? `${latest.exam_year}년 ${latest.exam_month}월`}</p>
      <h2 className="mt-3 text-[23px] font-bold leading-[1.32] tracking-[-0.025em]">{focus ? <>{focus.name}부터<br />풀이 방법을 점검해 봐요.</> : '독해에서 확인된 문제는 모두 맞혔어요.'}</h2>
      {focus && <p className="mt-3 text-[14px] leading-relaxed">이번 시험 {focus.name} {focus.total}문항 중 {focus.wrong}문항 오답으로 <strong>{focus.lostPoints}점</strong>을 놓쳤어요.</p>}
      <p className="mt-2 text-[12px] leading-relaxed" style={{ color: T.muted }}>{insight.examCount === 1 ? '아직 시험 1회 기록이에요. 고정된 약점이나 개선 여부를 판단하지 않아요.' : `공개된 시험 ${insight.examCount}회의 기록이에요. 시험마다 난도가 다를 수 있어요.`}</p>
      {focus && <ActionControl treatment="surface" type="button" onClick={() => setPlanOpen(true)} className={`${PRESS} mt-4 flex min-h-12 w-full items-center justify-between rounded-[14px] px-4 text-[14px] font-bold`} style={{ background: T.control, color: T.onControl }}>{focus.name} 보완 계획 보기 <ArrowRight size={18} aria-hidden /></ActionControl>}
    </section>

    {focus && planOpen && <section aria-label="보완 학습 계획"><Card title={`${focus.name} 보완 학습`} aside="풀이 연습 제안">
      <p className="text-[12px] leading-relaxed" style={{ color: T.muted }}>아래는 유형별 기본 연습 방법이에요. 실제 오답 원인은 선생님과 확인해 주세요.</p>
      <ol className="mt-4 space-y-3">{mockPracticeSteps(focus.name).map((step, index) => <li key={step} className="flex gap-3 text-[13px] leading-relaxed"><span className="tabular-nums" style={{ color: T.muted }}>{index + 1}.</span><span>{step}</span></li>)}</ol>
      <div className="mt-4 rounded-[14px] p-4" style={{ background: T.box }}><p className="text-[13px] font-semibold">새 문제 연습 · 자료 연결 대기</p><p className="mt-2 text-[12px] leading-relaxed" style={{ color: T.muted }}>현재 연결된 문제은행은 고3 기출이에요. 고{latest.school_grade}에 맞는 자료를 선생님이 확인한 뒤 배정해야 해요. 이전 오답을 새 문제로 제공하지 않아요.</p></div>
    </Card></section>}

    <Card title="이번 시험에서 놓친 배점" aside="독해 유형별">
      <p className="mb-4 text-[12px] leading-relaxed" style={{ color: T.muted }}>연습할 후보를 고르는 근거예요. 이 점수만큼 다음 성적이 오른다는 뜻은 아니에요.</p>
      <ul className="space-y-4">{insight.types.filter(type => type.wrong > 0).slice(0, 3).map(type => <li key={type.name}><div className="flex justify-between gap-3 text-[13px]"><span className="font-semibold">{type.name}</span><span className="tabular-nums">{type.wrong}/{type.total}문항 오답 · {type.lostPoints}점</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: T.box }} aria-hidden><div className="h-full rounded-full" style={{ width: `${type.lostPoints / maxLost * 100}%`, background: type.name === focus?.name ? T.blue : T.muted }} /></div></li>)}</ul>
      <details className="mt-4 text-[12px]" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-2`}>유형별 전체 결과와 오답 번호</summary><ul className="mt-2 space-y-3">{insight.types.map(type => <li key={type.name}>{type.name} · {type.total - type.wrong}/{type.total}문항 정답{type.numbers.length > 0 ? ` · 오답 ${type.numbers.join(', ')}번` : ''}</li>)}</ul></details>
    </Card>

    <Card title="보완한 뒤 무엇을 확인하나요?">
      <ol className="space-y-4 text-[13px]"><li><strong>1. 이번 시험 · 확인됨</strong><p className="mt-1" style={{ color: T.muted }}>{latest.raw_score ?? '미집계'}점{latest.grade ? ` · ${latest.grade}등급` : ''} · 독해 {insight.reading.correct}/{insight.reading.total}문항 정답</p></li><li><strong>2. 다른 문제로 연습 · 연결 대기</strong><p className="mt-1 leading-relaxed" style={{ color: T.muted }}>새 지문으로 같은 풀이 방법을 적용하는지 확인해요. 연습 결과는 시험 성적과 구분해요.</p></li><li><strong>3. 이후 시험 · 아직 확인 전</strong><p className="mt-1 leading-relaxed" style={{ color: T.muted }}>보완 학습을 배정하고 완료한 뒤 치른 시험에서 같은 유형의 정답 수를 확인해야 해요. 현재는 학습 완료 기록이 없어 전후 효과를 표시하지 않아요.</p></li></ol>
    </Card>
    <details className="px-1.5 text-[12px]" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-3`}>듣기와 독해 전체 결과</summary><p className="py-2">듣기 {insight.listening.correct}/{insight.listening.total} · 놓친 배점 {insight.listening.lost}점<br />독해 {insight.reading.correct}/{insight.reading.total} · 놓친 배점 {insight.reading.lost}점</p></details>
  </div>
}
