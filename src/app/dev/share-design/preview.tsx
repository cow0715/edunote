'use client'

import { useState } from 'react'
import { ParentAnalysis } from '@/app/share/[token]/parent-analysis'
import { TagDrawer, type DrawerTag } from '@/app/share/[token]/tag-drawer'
import type { StudentAnswer, Week } from '@/app/share/[token]/share-types'
import { buildShareAnalysis } from '@/lib/share-analysis'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { MockLearningAnalysis } from '@/app/share/[token]/mock-learning-analysis'
import type { MockLearningSample } from '@/lib/mock-learning-insight'

export type RecordedSample = { sample: string; weeks: Week[]; answers: StudentAnswer[] }

export function ShareDataPreview({ samples, mockSamples = [] }: { samples: RecordedSample[]; mockSamples?: MockLearningSample[] }) {
  const [purpose, setPurpose] = useState<'mock' | 'school'>(mockSamples.length > 0 ? 'mock' : 'school')
  const [selected, setSelected] = useState(samples[0]?.sample ?? '')
  const [scope, setScope] = useState('8')
  const [drawer, setDrawer] = useState<DrawerTag | null>(null)
  const sample = samples.find(item => item.sample === selected) ?? samples[0]
  const mockSample = mockSamples.find(item => item.sample === selected)
  if (!sample) return null
  const ordered = [...sample.weeks].sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? '') || a.week_number - b.week_number)
  const weeks = scope === 'all' ? ordered : ordered.slice(-Number(scope))
  const weekIds = new Set(weeks.map(week => week.id))
  const answers = sample.answers.filter(answer => answer.exam_question && weekIds.has(answer.exam_question.week_id))
  const summary = buildShareAnalysis(answers, weeks)
  const drawerAnswers = answers.filter(answer => !answer.is_correct && (!drawer?.weekId || answer.exam_question?.week_id === drawer.weekId) && (drawer?.id === '__all' || answer.exam_question?.exam_question_tag.some(tag => tag.concept_tag?.id === drawer?.id)))
  const dateRange = `${weeks[0]?.start_date ?? ''} ~ ${weeks.at(-1)?.start_date ?? ''}`
  return <main className="min-h-screen bg-[var(--share-canvas)] text-[var(--share-ink)]">
    <div className="mx-auto max-w-[430px] px-4 pb-12 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[18px] font-bold">실제 기록으로 비교</h1><ThemeToggle /></div>
      <p className="mt-2 text-[12px] leading-relaxed text-[var(--share-muted)]">운영 기록 3명 · 이름·연락처·학생 답안 제외 · 로컬 전용</p>
      <div className="mt-4 flex gap-2" role="group" aria-label="학습 목적">{([{ value: 'mock', label: '수능·모의고사 대비' }, { value: 'school', label: '내신 기록 (기존 시안)' }] as const).map(option => <button key={option.value} type="button" aria-pressed={purpose === option.value} onClick={() => { setPurpose(option.value); setDrawer(null) }} className="min-h-11 flex-1 rounded-[14px] px-2 text-[12px] font-semibold" style={{ background: purpose === option.value ? 'var(--control-selected)' : 'var(--share-box)', color: purpose === option.value ? 'var(--control-on-selected)' : 'var(--share-ink)' }}>{option.label}</button>)}</div>
      <div className="mt-4 flex gap-2" role="group" aria-label="학생 사례 선택">{samples.map(item => {
        const correct = item.answers.filter(answer => answer.is_correct).length
        const mock = mockSamples.find(candidate => candidate.sample === item.sample)?.records.at(-1)
        return <button key={item.sample} type="button" aria-pressed={selected === item.sample} onClick={() => { setSelected(item.sample); setDrawer(null) }} className="min-h-14 flex-1 rounded-[14px] px-2 py-2 text-[12px]" style={{ background: selected === item.sample ? 'var(--control-selected)' : 'var(--share-box)', color: selected === item.sample ? 'var(--control-on-selected)' : 'var(--share-ink)' }}><strong className="block">{item.sample}</strong><span className="text-[11px]">{purpose === 'mock' ? mock ? `${mock.raw_score}점 · ${mock.grade}등급` : '기록 없음' : `전체 ${Math.round(correct / item.answers.length * 100)}%`}</span></button>
      })}</div>
      {purpose === 'mock' ? mockSample ? <MockLearningAnalysis key={selected} sample={mockSample} /> : <p className="py-6 text-[13px]">공개된 모의고사 기록이 없습니다.</p> : <>
      <label className="mt-4 block text-[12px] text-[var(--share-muted)]">조회 범위<select aria-label="조회 범위" value={scope} onChange={event => { setScope(event.target.value); setDrawer(null) }} className="mt-2 block min-h-11 w-full rounded-[14px] bg-[var(--control-bg)] px-3 text-[13px] text-[var(--control-fg)]"><option value="4">최근 출제 4회</option><option value="8">최근 출제 8회</option><option value="all">전체 수집 기록 (학습기간 합산)</option></select></label>
      <p className="mt-2 text-[11px] text-[var(--share-muted)]">{dateRange} · {sample.sample} · 수집일 2026.10.15</p>
      <p className="mt-1 text-[11px] text-[var(--share-muted)]">아래 ‘선택 기간’은 위 조회 범위입니다. 회차별 시험 난도는 다를 수 있어요.</p>
      <ParentAnalysis key={`${selected}-${scope}`} summary={summary} weeks={weeks} answers={answers} onTagClick={(id, name, weekId) => setDrawer({ id, name, weekId })} onOpenWrongNote={() => setDrawer({ id: '__all', name: '전체' })} />
      <TagDrawer tag={drawer} answers={drawerAnswers} token="local-record-preview" weekLabelByWeekId={new Map(weeks.map(week => [week.id, week.start_date ?? `${week.week_number}회차`]))} onClose={() => setDrawer(null)} />
      </>}
    </div>
  </main>
}
