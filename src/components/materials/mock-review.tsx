'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import type { MockPreview } from '@/lib/weekly-mock'

type Question = MockPreview['items'][number]

function Artwork({ data, label }: { data: string; label: string }) {
  const [zoom, setZoom] = useState(false)
  const [failed, setFailed] = useState(false)
  if (failed) return <AlertMessage>그림을 표시할 수 없습니다. 원본을 확인해 주세요.</AlertMessage>
  return (
    <figure>
      <div className="overflow-auto rounded-xl bg-white p-2" tabIndex={0} aria-label={label}>
        {/* Keep untrusted SVG in an image context. Never mount its markup or open it as a document. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={label} className={zoom ? 'w-[200%] max-w-none' : 'w-full'} loading="lazy"
          src={'data:image/svg+xml;base64,' + data} onError={() => setFailed(true)} />
      </div>
      <ActionControl className="min-h-11 text-primary" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
        {zoom ? '원래 크기' : '그림 확대'}
      </ActionControl>
    </figure>
  )
}

export function MockReview({ preview, source }: { preview: MockPreview; source: string }) {
  const [filter, setFilter] = useState('전체')
  const [assets, setAssets] = useState<Record<string, string>>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { items } = preview
  const filters: [string, (q: Question) => boolean][] = [
    ['전체', () => true],
    ['듣기', q => q.type === 'listening'],
    ['그림·도표', q => !!q.figures?.length],
    ['응답란', q => !!q.response],
    ['정답만', q => !!q.answerOnly],
    ['공통 해설', q => q.unit.includes('-')],
    ['3점', q => q.points === 3],
    ['배점 확인', q => q.points !== 2 && q.points !== 3],
  ]
  const visible = items.filter(filters.find(([name]) => name === filter)![1])
  const threes = items.filter(q => q.points === 3)
  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/weekly-mocks?figures=1&' + source, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok || !data.figures) setError(data.error || '그림을 불러오지 못했습니다.')
      else setAssets(data.figures)
    } catch {
      setError('그림을 불러오지 못했습니다. 다시 시도해 주세요.')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div className="space-y-1 rounded-xl bg-muted p-4 text-sm leading-6">
        <p className="font-semibold">
          {preview.revision != null && '판본 r' + String(preview.revision).padStart(2, '0') + ' · '}
          {preview.answersMatched ? '정답표 ' + items.length + '문항 일치' : '원본 정답표 대조 필요'}
        </p>
        <p>2점 {items.filter(q => q.points === 2).length}문항 · 3점 {threes.length}문항</p>
        {threes.length > 0 && <p>3점 문항　{threes.map(q => q.seat).join(', ')}번</p>}
        <p className="text-muted-foreground">표시 배점을 원본과 대조하세요. 보관 후에도 채점과 학생 공개는 시작되지 않습니다.</p>
      </div>
      <div role="group" aria-label="검토 문항 필터" className="flex flex-wrap gap-2">
        {filters.map(([name, match]) => {
          const count = items.filter(match).length
          return count > 0 && (
            <ActionControl key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}
              className="min-h-11 rounded-xl bg-muted px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground">
              {name} {count}
            </ActionControl>
          )
        })}
      </div>
      {visible.some(q => q.figures?.length) && !assets && (
        <Button variant="outline" disabled={loading} onClick={load}>{loading ? '그림 불러오는 중' : '원본 그림 불러오기'}</Button>
      )}
      {error && <AlertMessage>{error}</AlertMessage>}
      <div className="divide-y">
        {visible.map(q => (
          <details key={q.seat} className="text-sm">
            <summary className="min-h-12 cursor-pointer py-3 leading-6">
              <strong>{q.seat}번</strong> · 원출처 {q.original}번 · 정답 {q.answer} · {q.points === null ? '배점 미정' : q.points + '점'}
              <span className="text-muted-foreground"> · {q.type === 'listening' ? '듣기' : q.type}
                {q.answerOnly && ' · 정답만'}{q.figures?.length ? ' · 그림' : ''}</span>
            </summary>
            <div className="space-y-4 pb-4 whitespace-pre-line text-base leading-7">
              <p className="font-semibold">{q.stem}</p>
              {q.figures?.map((path, i) => assets && Object.hasOwn(assets, path)
                ? <Artwork key={i} data={assets[path]} label={q.seat + '번 그림 ' + (i + 1)} />
                : <p key={i}>그림 {i + 1} · {assets ? '원본 확인 필요' : '위에서 원본 그림을 불러오세요.'}</p>)}
              {q.passage && <p>{q.passage}</p>}
              {q.response && <p>{q.response}: <span aria-label="응답 빈칸">________</span></p>}
              <ul className="space-y-1">{q.choices.map((choice, i) => <li key={i}>{choice}</li>)}</ul>
              <div className="rounded-xl bg-muted p-4">
                <strong>{q.answerOnly ? '정답만 수록' : q.unit + '번 ' + (q.unit.includes('-') ? '공통 해설' : '해설')}</strong>
                <p>{q.explanation.replace(/\u2003/g, ' ')}</p>
              </div>
            </div>
          </details>
        ))}
      </div>
    </div>
  )
}
