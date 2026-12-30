'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'
import { confirmAction } from '@/components/ui/confirm-action'
import { pointError, type GradingState } from '@/lib/materials/grading'
import type { MockPreview } from '@/lib/weekly-mock'

const endpoint = '/api/weekly-mocks/grading'

async function request<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { cache: 'no-store' })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || '처리하지 못했습니다.')
  return data
}

export function GradingPanel({ id, preview }: { id: string; preview: MockPreview }) {
  const [state, setState] = useState<GradingState>()
  const [draft, setDraft] = useState(() => preview.items.map(q => q.points === 2 || q.points === 3 ? Number(q.points) : 0))
  const [checked, setChecked] = useState(false)
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const approved = state?.approval
  const points = approved?.points ?? draft
  const total = points.reduce((sum, n) => sum + n, 0)
  const problem = pointError(points, preview.kind === 'full_mock')
  const targets = (state?.classes ?? []).flatMap(c => {
    const week = c.weeks.find(w => !w.assigned && w.id === selected[c.id])
    return week ? [{ classId: c.id, weekId: week.id, label: c.name + ' · ' + week.label }] : []
  })
  async function run(op: 'load' | 'approve' | 'assign') {
    if (busy) return
    if (op === 'load') setBusy(true)
    setError('')
    setMessage('')
    try {
      if (op !== 'load' && state) {
        const prompt = op === 'approve'
          ? preview.title + ' · ' + total + '점으로 채점을 승인할까요? 승인 후 이 판본의 배점은 변경할 수 없습니다.'
          : preview.title + ' · ' + total + '점\n' + targets.map(t => t.label).join(' / ') +
            '\n선택한 ' + targets.length + '개 반에 배정할까요? 주차 설정에 따라 학생이 바로 응시할 수 있습니다.'
        if (!await confirmAction(prompt)) return
        setBusy(true)
        const result = await request<{ message: string }>(endpoint, op === 'approve'
          ? { op, materialId: id, approved: true, hash: state.hash, answers: preview.items.map(q => q.answer), points }
          : { op, materialId: id, targets: targets.map(({ classId, weekId }) => ({ classId, weekId })) })
        setMessage(result.message)
        setSelected({})
        setChecked(false)
        setState(undefined)
      }
      setState(await request<GradingState>(endpoint + '?id=' + encodeURIComponent(id)))
      setSelected({})
      setChecked(false)
    } catch (e) {
      setError(e instanceof TypeError ? '통신이 끊겼습니다. 상태를 새로고침한 뒤 다시 확인하세요.'
        : e instanceof Error ? e.message : '결과를 확인할 수 없습니다. 새로고침해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return <section aria-label="채점 승인과 주차 배정" className="grid min-w-0 grid-cols-1 gap-3 border-y py-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-bold">{approved ? '채점 승인 완료 · ' + total + '점' : '배점 확정과 주차 배정'}</h3>
      <Button variant="outline" disabled={busy} onClick={() => void run('load')}>
        {busy ? '처리 중…' : state ? '상태 새로고침' : '채점·배정 관리'}
      </Button>
    </div>
    {message && <p role="status">{message}</p>}
    {error && <AlertMessage>{error}</AlertMessage>}
    {state && <>
      <details open={!approved}>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">
          {approved ? '승인한 정답·배점' : '문항별 정답·배점'} · {points.length}문항 · {total}점
        </summary>
        <p className="mb-3 text-muted-foreground">정답은 조판 원본 기준입니다. 배점을 바꿔도 원본은 유지됩니다.</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {preview.items.map((q, i) => <label key={q.seat} className="flex min-h-11 flex-wrap items-center justify-between gap-1 border-b py-1">
            <span>{q.seat}번 · 정답 {q.answer}
              {points[i] !== q.points && <small className="block text-muted-foreground">원본 {q.points == null ? '미정' : q.points + '점'}</small>}
            </span>
            {approved ? <strong>{points[i]}점</strong> :
              <NativeSelect aria-label={q.seat + '번 배점'} value={points[i]} disabled={busy} onChange={e => {
                const value = Number(e.target.value)
                setDraft(draft.map((v, index) => index === i ? value : v))
                setChecked(false)
              }}>
                <option value={0} disabled>선택</option><option value={2}>2점</option><option value={3}>3점</option>
              </NativeSelect>}
          </label>)}
        </div>
      </details>
      {!approved ? <>
        <p className="font-semibold">총 {total}점 · 3점 {points.filter(p => p === 3).length}문항</p>
        {problem && <AlertMessage>{problem}</AlertMessage>}
        {preview.answersMatched === false && <AlertMessage>정답표가 있는 EX2 판본을 등록하세요.</AlertMessage>}
        <label className="flex min-h-11 items-center gap-2">
          <ChoiceInput type="checkbox" checked={checked} disabled={busy || !!problem || preview.answersMatched === false}
            onChange={e => setChecked(e.target.checked)} />
          원본과 모든 정답·배점을 대조했습니다. 승인 후 배점은 고정됩니다.
        </label>
        <Button disabled={busy || !checked || !!problem} onClick={() => void run('approve')}>배점 확정 및 채점 승인</Button>
      </> : <>
        <h4 className="font-semibold">수능반별 주차 선택</h4>
        <p className="text-muted-foreground">배정할 반만 주차를 선택하세요. 기존 시험과 제출 기록은 유지되며 답안 입력은 각 주차 설정을 따릅니다.</p>
        {!state.classes.length && <p>배정할 수 있는 담당 수능반이 없습니다.</p>}
        {state.classes.map(c => <label key={c.id} className="grid min-w-0 gap-1 border-b pb-3">
          <span className="font-semibold break-words">{c.name}</span>
          {c.weeks.filter(w => w.assigned).map(w => <span key={w.id} className="text-muted-foreground">배정 완료 · {w.label}</span>)}
          <NativeSelect aria-label={c.name + ' 주차'} disabled={busy || !c.weeks.some(w => !w.assigned)}
            value={selected[c.id] ?? ''} onChange={e => setSelected({ ...selected, [c.id]: e.target.value })}>
            <option value="">{c.weeks.length ? '배정 안 함' : '등록된 주차 없음'}</option>
            {c.weeks.map(w => <option key={w.id} value={w.id} disabled={w.assigned}>{w.label}{w.assigned ? ' · 배정 완료' : ''}</option>)}
          </NativeSelect>
        </label>)}
        {targets.length > 100 && <AlertMessage>한 번에 최대 100개 반까지 배정할 수 있습니다.</AlertMessage>}
        <Button disabled={busy || !targets.length || targets.length > 100} onClick={() => void run('assign')}>
          선택한 {targets.length}개 반에 배정
        </Button>
      </>}
    </>}
  </section>
}
