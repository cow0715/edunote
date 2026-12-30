'use client'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { Input } from '@/components/ui/input'
import { confirmAction } from '@/components/ui/confirm-action'
import { paperLabel } from '@/lib/weekly-mock'

import type { Unfinished, WorkSource } from '@/lib/weekly-mock-client'
import { GradingPanel } from './grading-panel'
import { MockReview } from './mock-review'
import { MaterialList } from './material-list'
import Link from 'next/link'
import { useEffect, useState, useRef } from 'react'
import { ArrowLeft, FileArchive, UploadCloud, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { weeklyMockRequest as api, localWeeklyMocks } from '@/lib/weekly-mock-client'
import { type MockPreview, type SavedMock } from '@/lib/weekly-mock'
import { processBatch, eligible, pending, type BatchRow, type BatchAction } from '@/lib/weekly-mock-batch'

const card = 'rounded-[20px] border border-border bg-card p-5 space-y-4'
const labels = {
  pending: '검사 대기',
  review: '검토 대기',
  saved: '등록 완료',
  duplicate: '이미 등록됨',
  failed: '실패',
  blocked: '수정 필요',
}
const steps = { stage: '전송', inspect: '검사', confirm: '저장' }

export default function WeeklyMaterials({
  initialId,
  initialWork,
}: {
  initialId?: string
  initialWork?: string
}) {
  const [history, setHistory] = useState<Unfinished[] | null>([])
  const [list, setList] = useState<SavedMock[]>([])
  const [listFailed, setListFailed] = useState(false)
  const [rows, setRows] = useState<BatchRow<WorkSource>[]>([])
  const [active, setActive] = useState(0)
  const [saved, setSaved] = useState<{ id: string; preview: MockPreview } | null>(null)
  const [course, setCourse] = useState('')
  const [busy, setBusy] = useState('목록 불러오는 중')
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const lock = useRef(false)
  useEffect(() => {
    let live = true
    api<{ materials: SavedMock[]; unfinished?: Unfinished[] | null }>()
      .then(async (data) => {
        if (live) {
          setList(data.materials)
          setHistory(data.unfinished === undefined ? [] : data.unfinished)
          if (initialWork) {
            const selected = data.unfinished?.find((w) => w.id === initialWork)
            if (!selected) {
              setProblem('선택한 작업이 만료되었거나 종료되었습니다. 목록을 확인해 주세요.')
              return
            }
            const next = await processBatch(
              [
                {
                  ...pending<WorkSource>({ name: selected.filename, workKey: selected.id }),
                  key: selected.id,
                },
              ],
              localWeeklyMocks,
              'inspect',
            )
            if (live) {
              setCourse(selected.course ?? '')
              setRows(next)
              setActive(0)
              setSaved(null)
            }
          } else if (initialId) {
            try {
              const item = await api<{ preview: MockPreview }>(undefined, initialId)
              if (live) setSaved({ id: initialId, preview: item.preview })
            } catch {
              if (live) setProblem('선택한 자료를 불러오지 못했습니다. 목록에서 다시 선택해 주세요.')
            }
          }
        }
      })
      .catch(() => {
        if (live) setListFailed(true)
      })
      .finally(() => {
        if (live) setBusy('')
      })
    return () => {
      live = false
    }
  }, [initialId, initialWork])
  async function run(status: string, fn: () => Promise<void>) {
    if (busy || lock.current) return
    lock.current = true
    setBusy(status)
    setNotice('')
    setProblem('')
    try {
      await fn()
    } catch (e) {
      setProblem(e instanceof Error ? e.message : '처리하지 못했습니다.')
    } finally {
      setBusy('')
      lock.current = false
    }
  }
  function batch(action: BatchAction, input = rows) {
    const storing = action === 'register' || action === 'retryRegistration'
    const label = storing ? '저장 중' : 'ZIP 검사 중'
    void run(label, async () => {
      setSaved(null)
      const next = await processBatch(input, localWeeklyMocks, action, {
        course,
        progress: (current, index, done, total) => {
          setBusy(label + ' · ' + (done + 1) + ' / ' + total + ' · ' + current[index].source.name)
          setRows(current)
        },
      })
      setRows(next)
      // A replacement may fail to arrive. Keep the previous ZIP until its replacement passed inspection.
      const obsolete = next.flatMap((row, index) => {
        const previous = rows[index]?.key
        if (previous && previous !== row.key && (row.phase === 'review' || row.phase === 'duplicate'))
          return [previous]
        if (row.phase === 'duplicate' && row.receipt && row.key && input[index]?.phase === 'review')
          return [row.key]
        return []
      })
      if (obsolete.length) {
        try {
          await api({ op: 'dismiss', keys: obsolete })
          setHistory((old) => old?.filter((w) => !obsolete.includes(w.id)) ?? null)
        } catch {
          setProblem('이전 임시 작업을 종료하지 못했습니다. 미완료 목록을 확인해 주세요.')
        }
      }
      setHistory(
        (old) =>
          old?.filter(
            (w) => !next.some((r) => r.key === w.id && (r.phase === 'saved' || r.phase === 'duplicate')),
          ) ?? null,
      )
      const changed = next.flatMap((r, i) => (eligible(input[i], action) ? [i] : []))
      setActive(changed.find((i) => next[i].failure) ?? changed[0] ?? 0)
      const added = changed.flatMap((i) => (next[i].receipt ? [next[i].receipt!.material] : []))
      if (added.length)
        setList((old) => Array.from(new Map([...added, ...old].map((m) => [m.id, m])).values()))
      const n = changed.filter((i) => next[i].phase === 'saved').length
      if (n) setNotice(n + '건을 교사 자료함에 등록했습니다. 학생에게는 공개되지 않습니다.')
    })
  }
  const waiting = history?.filter((work) => !rows.some((row) => row.key === work.id))
  const workKeys = rows.flatMap((row) =>
    row.key && row.phase !== 'saved' && row.phase !== 'duplicate' ? [row.key] : [],
  )
  async function reloadMaterials() {
    const result = await api<{ materials: SavedMock[]; unfinished?: Unfinished[] | null }>()
    setList(result.materials)
    setHistory(result.unfinished ?? null)
    setListFailed(false)
    return result.unfinished
  }
  async function refreshHistory() {
    if (!(await reloadMaterials())) throw new Error('미완료 목록을 확인하지 못했습니다.')
  }
  function resume(group: Unfinished[]) {
    const season = group[0].course
    if (season && course.trim() !== season) {
      if (rows.some((r) => r.phase === 'review')) {
        setProblem('진행 중인 자료를 먼저 저장하거나 보류해 주세요.')
        return
      }
      setCourse(season)
    }
    batch('inspect', [
      ...rows,
      ...group.map((w) => ({ ...pending<WorkSource>({ name: w.filename, workKey: w.id }), key: w.id })),
    ])
  }
  const current = saved ? undefined : rows[active]
  const p = saved?.preview ?? current?.inspection?.preview
  const materialId = saved?.id ?? current?.receipt?.material.id ?? current?.inspection?.existing
  const figureSource = new URLSearchParams(materialId
    ? { id: materialId }
    : { work: current?.key ?? '', sha256: current?.inspection?.sha256 ?? '' }).toString()
  const count = (action: BatchAction) => rows.filter((r) => eligible(r, action)).length
  const selected = count('register')
  const failed = rows.filter((r) => r.failure)
  const reviewed = rows.some((r) => r.phase === 'review')
  const retrySave = count('retryRegistration')
  const retryCheck = count('retryInspection')
  return (
    <main className="mx-auto max-w-5xl space-y-5 pb-12 text-foreground">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground" href="/materials">
        <ArrowLeft size={16} />
        통합자료실
      </Link>
      <div>
        <h1 className="text-2xl font-bold">강사 제작 · 하프 및 풀 모의고사</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          회차별로 원본을 대조한 뒤 승인해 주세요. 승인한 자료는 본인 자료실에만 저장되며 학생에게 배정되지 않습니다.
        </p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-[20px] border border-dashed border-primary bg-card p-6 text-center focus-within:ring-2">
            <UploadCloud className="text-primary" aria-hidden />
            <span className="font-semibold">EX2 ZIP 선택</span>
            <span className="max-w-full break-all text-xs text-muted-foreground">
              회차별 ZIP 여러 개 · 파일당 최대 32MB
            </span>
            <input
              className="sr-only"
              type="file"
              multiple
              accept=".zip"
              disabled={!!busy}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ''
                if (files.length) batch('inspect', [...rows, ...files.map((f) => pending(f))])
              }}
            />
          </label>
          <section className={card}>
            <h2 className="font-bold">미완료 작업 {waiting?.length}</h2>
            {waiting?.length ? (
              <div className="max-h-96 divide-y overflow-auto">
                {waiting.map((w) => (
                  <div key={w.id} className="space-y-1 py-3 text-sm">
                    <p className="break-all font-semibold">{w.filename}</p>
                    <p className="break-words">
                      {w.course || '과정 미지정'} ·{' '}
                      {
                        {
                          upload: '전송 확인',
                          inspect: '검사 중단',
                          review: '검토 대기',
                          confirm: '저장 확인',
                          blocked: '수정 필요',
                        }[w.stage]
                      }
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(w.expires_at).toLocaleDateString('ko-KR')} 만료
                    </p>
                    <div className="flex gap-3">
                      <ActionControl
                        className="min-h-12 font-semibold text-primary"
                        disabled={!!busy}
                        onClick={() => resume([w])}
                      >
                        이어서 검토
                      </ActionControl>
                      <ActionControl
                        className="min-h-12 text-muted-foreground"
                        disabled={!!busy}
                        onClick={async () => {
                          if (
                            await confirmAction(
                              '이 작업을 종료할까요? 임시 ZIP은 정리되며 등록한 시험은 유지됩니다.',
                            )
                          )
                            void run('작업 종료 중', async () => {
                              await api({ op: 'dismiss', keys: [w.id] })
                              await refreshHistory()
                            })
                        }}
                      >
                        작업 종료
                      </ActionControl>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {history ? '보관 중인 다른 작업이 없습니다.' : '미완료 목록을 불러오지 못했습니다.'}
              </p>
            )}
            {waiting && waiting.length > 1 && waiting.every((w) => w.course === waiting[0].course) && (
              <Button variant="outline" disabled={!!busy} onClick={() => resume(waiting)}>
                모두 이어서 검토
              </Button>
            )}
            <ActionControl
              className="block min-h-12 text-sm text-primary"
              disabled={!!busy}
              onClick={() => void run('목록 확인 중', refreshHistory)}
            >
              목록 새로고침
            </ActionControl>
          </section>
          <section className={card}>
            <h2 className="font-bold">등록한 시험 {list.length}</h2>
            {listFailed ? (
              <Button
                variant="outline"
                disabled={!!busy}
                onClick={() => void run('목록 불러오는 중', async () => { await reloadMaterials() })}
              >
                목록 다시 불러오기
              </Button>
            ) : busy === '목록 불러오는 중' ? null : (
              <MaterialList
                materials={list}
                disabled={!!busy}
                selectedId={
                  saved?.id ??
                  current?.receipt?.material.id ??
                  current?.inspection?.existing ??
                  current?.inspection?.compareId
                }
                onSelect={(id) =>
                  void run('자료 불러오는 중', async () => {
                    const data = await api<{ preview: MockPreview }>(undefined, id)
                    setSaved({ id, preview: data.preview })
                  })
                }
              />
            )}
          </section>
        </div>
        <div className="min-w-0 space-y-4">
          {busy && (
            <p role="status" className="break-all text-sm">
              {busy}…
            </p>
          )}

          {problem && (
            <AlertMessage className="break-words text-sm text-destructive">
              {problem}
            </AlertMessage>
          )}
          {!!rows.length && (
            <section className={card}>
              <h2 className="font-bold">이번 작업 · {rows.length}건</h2>
              <p className="text-sm text-muted-foreground" role="status">
                등록 {rows.filter((r) => r.phase === 'saved').length} · 중복{' '}
                {rows.filter((r) => r.phase === 'duplicate').length} · 검토{' '}
                {rows.filter((r) => r.phase === 'review').length} · 실패 {failed.length}
              </p>
              <div className="max-h-80 divide-y overflow-y-auto">
                {rows.map((row, index) => (
                  <div key={index} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <ActionControl
                      type="button"
                      className="min-h-12 min-w-0 flex-1 break-all text-left aria-pressed:text-primary"
                      disabled={!!busy}
                      aria-pressed={current === row}
                      onClick={() => {
                        setActive(index)
                        setSaved(null)
                        setNotice('')
                        setProblem('')
                      }}
                    >
                      {row.inspection && (
                        <strong className="block">
                          {paperLabel(
                            row.inspection.preview.number,
                            row.inspection.preview.form,
                            row.inspection.preview.kind,
                          )}{' '}
                          · {row.inspection.preview.items.length}문항
                        </strong>
                      )}
                      {row.source.name}
                    </ActionControl>
                    <span className={row.failure ? 'text-destructive' : 'text-muted-foreground'}>
                      {row.phase === 'review' && row.approved ? '승인 선택' : labels[row.phase]}
                    </span>
                    {row.failure && (
                      <div className="w-full break-words text-sm">
                        <p className="text-destructive">
                          {steps[row.failure.step]} · {row.failure.message}
                        </p>
                        {row.failure.approval && <p>승인 과정 · {row.failure.approval.course}</p>}
                        <label className="inline-flex min-h-12 cursor-pointer items-center text-primary focus-within:ring-2">
                          수정 ZIP 선택
                          <input
                            type="file"
                            className="sr-only"
                            aria-label={row.source.name + ' 수정 ZIP 선택'}
                            accept=".zip"
                            disabled={!!busy}
                            onChange={(e) => {
                              const f = e.target.files?.[0]
                              e.target.value = ''
                              if (f)
                                batch(
                                  'inspect',
                                  rows.map((x, i) => (i === index ? pending(f) : x)),
                                )
                            }}
                          />
                        </label>
                        {row.phase === 'blocked' && row.failure.step === 'confirm' && (
                          <Button
                            variant="outline"
                            disabled={!!busy}
                            onClick={() =>
                              batch(
                                'inspect',
                                rows.map((x, i) =>
                                  i === index ? { ...pending(x.source), key: x.key } : x,
                                ),
                              )
                            }
                          >
                            다시 검토
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {!!failed.length && (
                <div className="flex flex-wrap gap-2">
                  {!!retryCheck && (
                    <Button variant="outline" disabled={!!busy} onClick={() => batch('retryInspection')}>
                      검사 실패 {retryCheck}건 재시도
                    </Button>
                  )}
                  {!!retrySave && (
                    <Button variant="outline" disabled={!!busy} onClick={() => batch('retryRegistration')}>
                      저장 실패 {retrySave}건 재시도
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          failed
                            .map((r) => {
                              const item = r.inspection?.preview
                              return [
                                'EX2',
                                item
                                  ? paperLabel(item.number, item.form, item.kind)
                                  : rows.indexOf(r) + 1 + '번째 파일',
                                steps[r.failure!.step],
                                r.phase === 'failed' ? '재시도' : '수정 필요',
                                r.failure!.message,
                              ].join(' · ')
                            })
                            .join('\n'),
                        )
                        setNotice('오류 보고서를 복사했습니다.')
                      } catch {
                        setProblem('오류 문구를 직접 선택해 복사해 주세요.')
                      }
                    }}
                  >
                    오류 복사
                  </Button>
                </div>
              )}
              {reviewed && (
                <>
                  <label className="block text-sm font-semibold">
                    과정 및 시즌
                    <Input
                      className="mt-2 block w-full rounded-xl border bg-background p-3"
                      placeholder="예) 2027 수능반 시즌1"
                      maxLength={80}
                      value={course}
                      disabled={!!busy}
                      onChange={(e) => {
                        setCourse(e.target.value)
                        setRows(rows.map((r) => (r.phase === 'review' ? { ...r, approved: false } : r)))
                        setProblem('')
                      }}
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    회차를 선택해 아래에서 대조하세요. 과정 변경 시 승인 선택이 해제됩니다.
                  </p>
                  <Button
                    variant="action"
                    className="h-12 w-full"
                    disabled={!selected || !course.trim() || !!busy}
                    onClick={() => batch('register')}
                  >
                    {rows.length === 1 ? '자료함에 등록' : '선택한 ' + selected + '건 등록'}
                  </Button>
                </>
              )}
              <p className="text-xs text-muted-foreground">
                임시 ZIP은 마지막 작업부터 14일간 보관합니다. 이어서 검토할 때 승인 여부를 다시 확인합니다.
                전송이 끝나지 않은 파일은 다시 선택해 주세요.
              </p>
              {workKeys.length > 0 && (
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() =>
                    void run('진행 상황 저장 중', async () => {
                      const keys = rows.flatMap((r) => (r.key && r.phase === 'review' ? [r.key] : []))
                      if (keys.length) await api({ op: 'pause', keys, course })
                      await refreshHistory()
                      setRows([])
                      setCourse('')
                      setActive(0)
                      setSaved(null)
                      setNotice('미완료 작업에서 이어서 검토할 수 있습니다.')
                    })
                  }
                >
                  나중에 계속하기
                </Button>
              )}
              {!busy && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    if (
                      (reviewed || failed.length) &&
                      !await confirmAction(
                        '현재 목록의 미등록 작업을 종료할까요? 임시 ZIP은 정리되며 등록한 자료는 유지됩니다.',
                      )
                    )
                      return
                    void run('작업 종료 중', async () => {
                      if (workKeys.length) await api({ op: 'dismiss', keys: workKeys })
                      setHistory((old) => old?.filter((w) => !workKeys.includes(w.id)) ?? null)
                      setRows([])
                      setActive(0)
                      setSaved(null)
                      setNotice('')
                      setProblem('')
                    })
                  }}
                >
                  작업 목록 비우기
                </Button>
              )}
            </section>
          )}
          {notice && (
            <p role="status" className="flex gap-2 rounded-xl bg-muted p-4 text-sm">
              <CheckCircle2 size={18} />
              {notice}
            </p>
          )}
          {!p && !busy && !rows.length && (
            <section className={card}>
              <FileArchive className="text-muted-foreground" />
              <h2 className="font-semibold">시험지를 선택해 주세요</h2>
              <p className="text-sm text-muted-foreground">
                문항 번호와 해설 정답표를 대조합니다. 원본 ZIP은 교사용 비공개 저장소에 업로드되며, 검토 후
                등록을 눌러야 자료함에 추가됩니다.
              </p>
            </section>
          )}
          {p && (
            <>
              <section key={saved?.id ?? current?.key} className={card}>
                <div className="text-sm font-semibold text-primary">
                  {current ? labels[current.phase] : '등록 완료'} · {paperLabel(p.number, p.form, p.kind)}
                </div>
                <h2 className="break-words text-xl font-bold">{p.title}</h2>
                <div className="flex flex-wrap gap-4 text-sm font-semibold">
                  <span>{p.items.length}문항</span>
                  <span>해설 {p.units}묶음</span>
                  <span>표시 배점 {p.total === null ? '미확정' : p.total + '점'}</span>
                </div>
                <div className="break-all text-xs leading-6 text-muted-foreground">
                  문제지 · {p.paper}
                  <br />
                  해설지 · {p.commentary}
                  {p.externalId && (
                    <>
                      <br />
                      자료 ID · {p.externalId}
                    </>
                  )}
                </div>
                {p.warnings.map((w) => (
                  <p key={w} className="rounded-xl bg-muted p-3 text-sm">
                    {w}
                  </p>
                ))}
                {materialId && <GradingPanel key={'grading-' + materialId} id={materialId} preview={p} />}
                <MockReview key={'preview-' + (current?.inspection?.sha256 ?? saved?.id)} preview={p} source={figureSource} />
              </section>

              {current?.phase === 'review' && (
                <section className={card}>
                  <label className="flex min-h-12 items-center gap-2 text-sm">
                    <ChoiceInput
                      type="checkbox"
                      checked={!!current.approved}
                      disabled={!!busy || !course.trim()}
                      onChange={(e) => {
                        const approved = e.target.checked
                        setRows(rows.map((r, i) => (i === active ? { ...r, approved } : r)))
                        setProblem('')
                      }}
                    />
                    {paperLabel(p.number, p.form, p.kind)} 문항과 정답을 원본과 대조했습니다.
                  </label>
                  {rows.length > 1 && (
                    <Button
                      variant="outline"
                      disabled={
                        !!busy || !rows.some((r, i) => i !== active && r.phase === 'review' && !r.approved)
                      }
                      onClick={() => {
                        const i = rows.findIndex(
                          (r, i) => i > active && r.phase === 'review' && !r.approved,
                        )
                        setActive(
                          i < 0
                            ? rows.findIndex((r, i) => i !== active && r.phase === 'review' && !r.approved)
                            : i,
                        )
                      }}
                    >
                      다음 미검토 자료
                    </Button>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}

