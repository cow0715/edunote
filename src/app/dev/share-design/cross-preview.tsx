'use client'

import { useState, type ReactNode } from 'react'
import { buildCrossLearningInsight, RESPONSE_LABELS, type CrossLearningRow } from '@/lib/cross-learning-insight'
import { Card } from '@/app/share/[token]/share-components'
import { PRESS, T } from '@/app/share/[token]/share-tokens'
import { ThemeToggle } from '@/components/layout/theme-toggle'

export function CrossAnalysisPreview({ rows, children }: { rows: CrossLearningRow[]; children?: ReactNode }) {
  const [showPrevious, setShowPrevious] = useState(false)
  const students = [...new Set(rows.map(row => row.student))].sort((a, b) => a - b)
  const [selection, setSelection] = useState(() => {
    const grouped = new Map<string, CrossLearningRow[]>()
    for (const row of rows) {
      const key = `${row.student}:${row.period}`
      const group = grouped.get(key) ?? []
      group.push(row)
      grouped.set(key, group)
    }
    const groups = [...grouped.values()].sort((a, b) => Number(b[0].is_current) - Number(a[0].is_current) || b[0].period_start.localeCompare(a[0].period_start))
    const initial = groups.find(group => buildCrossLearningInsight(group).priorities.length > 0)?.[0] ?? rows[0]
    return { student: initial?.student ?? 0, period: initial?.period ?? 0 }
  })
  const periods = [...new Map(rows.filter(row => row.student === selection.student).map(row => [row.period, row])).values()].sort((a, b) => b.period_start.localeCompare(a.period_start))
  const selected = rows.filter(row => row.student === selection.student && row.period === selection.period)
  const insight = buildCrossLearningInsight(selected)
  const first = selected[0]
  const focus = insight.priorities[0]
  const label = (row: CrossLearningRow) => `${row.tag} · ${RESPONSE_LABELS[row.question_style] ?? row.question_style}`
  if (!first) return <p className="p-6">비교할 진단평가 기록이 없어요.</p>
  return <main className="min-h-screen bg-[var(--share-canvas)] text-[var(--share-ink)]"><div className="mx-auto max-w-[430px] space-y-4 px-4 pb-12 pt-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[18px] font-bold">진단평가 · 개인별 학습 분석</h1><ThemeToggle /></div>
    <p className="text-[11px] leading-relaxed" style={{ color: T.muted }}>운영 기록 46명·15개 학습기간으로 검토하는 로컬 시안입니다. 학생은 익명이며 분류 기준은 검증 중입니다.</p>
    <div className="grid grid-cols-2 gap-2">
      <label className="text-[12px]" style={{ color: T.muted }}>학생<select aria-label="익명 학생 선택" value={selection.student} onChange={event => {
        const student = Number(event.target.value)
        const latest = rows.filter(row => row.student === student).sort((a, b) => b.period_start.localeCompare(a.period_start))[0]
        setSelection({ student, period: latest.period })
      }} className="mt-2 block min-h-11 w-full rounded-[14px] px-3" style={{ background: T.box, color: T.ink }}>{students.map(student => <option key={student} value={student}>학생 {String(student).padStart(2, '0')}</option>)}</select></label>
      <label className="text-[12px]" style={{ color: T.muted }}>학습기간<select aria-label="학습기간 선택" value={selection.period} onChange={event => setSelection({ ...selection, period: Number(event.target.value) })} className="mt-2 block min-h-11 w-full rounded-[14px] px-3" style={{ background: T.box, color: T.ink }}>{periods.map(period => <option key={period.period} value={period.period}>{period.period_start} 시작{period.is_current ? ' · 현재 설정' : ''}</option>)}</select></label>
    </div>
    <section aria-label="선택 기간 학습 인사이트" className="px-1.5 pt-3">
      <p className="text-[12px]" style={{ color: T.muted }}>선택한 학습기간의 진단평가{first.is_current ? '' : ' · 지난 기간 기록'}</p>
      <h2 className="mt-3 text-[23px] font-bold leading-[1.32] tracking-[-0.025em]">{focus ? <>{focus.tag} {RESPONSE_LABELS[focus.question_style]}을<br />먼저 점검해 보세요.</> : insight.strengths.length ? '잘 유지한 내용과\n놓친 부분을 함께 살펴봐요.' : '기록된 결과부터\n차근차근 살펴봐요.'}</h2>
      <p className="mt-3 text-[13px] leading-relaxed" style={{ color: T.body }}>{focus ? `${focus.weeks}회 출제의 ${focus.n}문항 중 ${focus.correct}문항 정답이었고, 선택 기간 마지막 3개 출제 주차에도 오답 ${focus.recent_wrong}개가 있었어요.` : '개인 보완 후보를 강하게 추천할 근거가 아직 충분하지 않아요. 약점을 억지로 정하지 않고 확인된 결과를 보여드려요.'}</p>
    </section>
    {insight.priorities.length > 0 && <Card title="먼저 점검할 내용"><ul className="space-y-5">{insight.priorities.slice(0, 2).map(row => <CrossEvidence key={`${row.student}-${row.period}-${row.tag_id}-${row.question_style}`} row={row} kind="priority" />)}</ul></Card>}
    {insight.common.length > 0 && <Card title="같은 문제를 함께 어려워했어요"><p className="mb-4 text-[12px] leading-relaxed" style={{ color: T.muted }}>정답률이 낮다는 이유만으로 개인의 핵심 약점으로 올리지 않았어요. 수업에서 함께 점검할 내용이에요.</p><ul className="space-y-5">{insight.common.slice(0, 2).map(row => <CrossEvidence key={`${row.student}-${row.period}-${row.tag_id}-${row.question_style}`} row={row} kind="common" />)}</ul></Card>}
    {insight.strengths.length > 0 && <Card title="잘 유지하고 있는 내용"><ul className="space-y-5">{insight.strengths.slice(0, 2).map(row => <CrossEvidence key={`${row.student}-${row.period}-${row.tag_id}-${row.question_style}`} row={row} kind="strength" />)}</ul></Card>}
    {insight.recentClear.length > 0 && <Card title="이전 오답은 최근 기록과 나눠 봐요"><ul className="space-y-4">{insight.recentClear.slice(0, 2).map(row => <li key={`${row.student}-${row.period}-${row.tag_id}-${row.question_style}`}><strong className="text-[13px]">{label(row)}</strong><p className="mt-1 text-[12px] leading-relaxed" style={{ color: T.muted }}>기간 중 {row.wrong_weeks}회에서 오답이 있었지만 마지막 3개 출제 주차의 해당 {row.recent_n}문항은 모두 정답이에요. 더 이상 약점이 없다고 확정하는 뜻은 아니에요.</p></li>)}</ul></Card>}
    <details className="px-1.5 text-[12px]" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-3`}>전체 항목과 판단을 보류한 기록 ({selected.filter(row => row.tag).length}개)</summary><ul className="mt-2 space-y-3">{selected.filter(row => row.tag).map(row => <li key={`${row.student}-${row.period}-${row.tag_id}-${row.question_style}`}><strong>{label(row)}</strong><p>{row.correct}/{row.n}문항 정답 · {row.weeks}회 출제 · 원래 문제 {row.parents}개</p><p>{insight.limited.includes(row) ? '판단 보류 · 출제 회차나 문항 근거가 부족해요.' : row.peer_covered < row.n * .8 ? '동일 문항 비교 기록이 부족해요.' : '전체 결과 · 개인 약점으로 확정하지 않아요.'}</p></li>)}</ul>{insight.untagged > 0 && <p className="mt-3">유형 미분류 {insight.untagged}개 응답은 유형 추천에서 제외했어요.</p>}</details>
    <details className="px-1.5 text-[11px] leading-relaxed" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-3`}>분석 범위와 시안의 판단 기준</summary><p>기간 밖의 기록은 합치지 않아요. 무효·전원정답·재검토 대기 답안은 제외했어요. 같은 이름의 태그도 영역과 실제 응답 형식이 다르면 분리해요.</p><p className="mt-2">후보 판단은 10문항·원래 문제 6개·3회 출제부터 검토해요. 동일 문항을 푼 다른 학생이 3명 이상인 응답이 80% 이상일 때 비교하며, 본인은 제외해요. 본인이 응시한 문항별 다른 학생 정답률을 평균한 참고값으로 난도를 정식 보정한 점수가 아니에요.</p><p className="mt-2">우선 후보는 비교값보다 15%p 이상 낮고 정답 하나를 더 맞혀도 그 경계를 넘지 않으며, 오답이 2회 이상 출제에서 반복되고 한 주차에 문항이 절반 넘게 몰리지 않으며 기간 마지막 3개 출제 주차에 오답 2개 이상이 있을 때 소개해요. 함께 어려웠던 항목은 정답률 60% 미만이지만 비교값보다 5%p 넘게 낮지 않은 경우예요. 강점은 기간 정답률 80% 이상이고 비교값 이상이며 마지막 3개 출제 주차에 해당 3문항 이상이 모두 정답인 경우예요. 모두 시안용 규칙으로 통계적 유의성·고정된 실력·오답 원인을 확정하지 않아요.</p></details>
    {children && <div className="text-[12px]" style={{ color: T.muted }}><button type="button" aria-expanded={showPrevious} onClick={() => setShowPrevious(value => !value)} className={`${PRESS} min-h-11 py-3`}>이전 내신·모의고사 시안 {showPrevious ? '접기' : '비교'}</button>{showPrevious && children}</div>}
  </div></main>
}

function CrossEvidence({ row, kind }: { row: CrossLearningRow; kind: 'priority' | 'common' | 'strength' }) {
  const rate = Math.round(row.matched_rate!)
  return <li>
    <p className="text-[15px] font-bold">{row.tag} <span className="text-[12px] font-medium" style={{ color: T.muted }}>{RESPONSE_LABELS[row.question_style]}</span></p>
    <p className="mt-2 text-[14px] tabular-nums">{row.n}문항 중 {row.correct}문항 정답 <span className="text-[12px]" style={{ color: T.muted }}>· {row.weeks}회 출제</span></p>
    <div className="mt-3 space-y-2 text-[11px] tabular-nums" aria-label="동일 문항 결과 참고 비교">{[{ label: '내 결과 (비교 문항)', value: rate, color: T.body2 }, { label: '같은 문항의 다른 학생', value: Math.round(row.expected!), color: T.muted }].map(bar => <div key={bar.label}><div className="flex justify-between gap-2"><span style={{ color: T.muted }}>{bar.label}</span><span>{bar.value}%</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: T.box }} aria-hidden><div className="h-full rounded-full" style={{ width: `${bar.value}%`, background: bar.color }} /></div></div>)}</div>
    <p className="mt-3 text-[12px] leading-relaxed" style={{ color: T.body }}>{kind === 'priority' ? `기간 중 ${row.wrong_weeks}회에서 오답이 있었어요. 어떤 단계에서 막혔는지 선생님과 먼저 확인해 보세요.` : kind === 'common' ? '다른 학생들도 어려워한 문항이에요. 개인에게만 어려운 내용인지 구분해서 봐요.' : `기간 마지막 3개 출제 주차의 해당 ${row.recent_n}문항은 모두 맞혔어요. 이 결과를 유지하는지 다음 평가에서 확인해요.`}</p>
    <details className="mt-1 text-[11px] leading-relaxed" style={{ color: T.muted }}><summary className={`${PRESS} cursor-pointer py-3`}>왜 이렇게 안내하나요?</summary><p>{row.category} · {RESPONSE_LABELS[row.question_style]}을 따로 집계했어요. 소문항 {row.n}개는 원래 문제 번호 기준 {row.parents}개에서 나왔고, 한 주차에 최대 {row.max_week_n}개가 포함돼요.</p><p className="mt-2">비교 가능한 {row.peer_covered}개 응답에서 본인 {Number(row.matched_rate).toFixed(1)}%, 동일 문항의 다른 학생 참고값 {Number(row.expected).toFixed(1)}%예요. 마지막 관측일은 {row.last_seen}이에요. 정답률 차이만으로 오답 원인이나 학습 효과를 단정하지 않아요.</p></details>
  </li>
}
