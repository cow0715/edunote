'use client'
import { ActionControl, DataTable, AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { confirmAction } from '@/components/ui/confirm-action'

import { FileUpload } from '@/components/ui/file-upload'

import { useState, useRef, useEffect } from 'react'
import { errorMessage, runOrReport } from '@/lib/async-ui'
import { Play, RotateCcw, CheckCircle2, XCircle, Loader2, ChevronDown, ChevronUp, Trash2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { getModelCatalog } from '@/lib/llm/models'

// ── 상수 ──────────────────────────────────────────────────────────────────

const MODELS = getModelCatalog().map((model) => ({
  ...model,
  color: model.id.includes('haiku') ? 'bg-emerald-500' : model.id.includes('opus') ? 'bg-violet-500' : 'bg-blue-500',
}))

type ModelId = (typeof MODELS)[number]['id']

const FUNCTIONS = [
  {
    id: 'parseAnswerSheet',
    label: '해설지 파싱',
    desc: '해설지 PDF/이미지 → 정답·유형 JSON',
    inputType: 'file' as const,
    accept: '.pdf,image/*',
  },
  {
    id: 'parseExamBankPage',
    label: '기출 문제 파싱',
    desc: '수능/모의고사 PDF/이미지 → 문제 JSON',
    inputType: 'file' as const,
    accept: '.pdf,image/*',
  },
  {
    id: 'parseVocabPdf',
    label: '단어장 파싱',
    desc: '단어 PDF/이미지 → 단어 목록 JSON',
    inputType: 'file' as const,
    accept: '.pdf,image/*',
  },
  {
    id: 'gradeVocabItems',
    label: '단어 채점',
    desc: '단어 목록 JSON → 채점 결과',
    inputType: 'json' as const,
    placeholder: `[
  { "number": 1, "english_word": "abandon", "student_answer": "포기하다", "correct_answer": "버리다" },
  { "number": 2, "english_word": "abundant", "student_answer": "풍부한", "correct_answer": "풍부한" }
]`,
  },
]

type FnId = (typeof FUNCTIONS)[number]['id']

const MAX_HISTORY = 30

// ── 타입 ──────────────────────────────────────────────────────────────────

type RunResult = {
  status: 'loading' | 'done' | 'error'
  result?: unknown
  error?: string
  inputTokens: number | null
  outputTokens: number | null
  cost: number | null
  durationMs: number
}

type HistoryEntry = {
  id: string
  timestamp: number
  fnId: FnId
  fnLabel: string
  fileName?: string
  results: Partial<Record<ModelId, RunResult>>
  note: string
}

// ── 유틸 ──────────────────────────────────────────────────────────────────

function fileToBase64(file: File): Promise<{ data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      const [header, data] = dataUrl.split(',')
      const mimeType = header.match(/:(.*?);/)?.[1] ?? file.type
      resolve({ data, mimeType })
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function formatCost(cost: number | null | undefined) {
  if (cost == null) return '미확인'
  if (cost < 0.001) return `$${cost.toFixed(6)}`
  return `$${cost.toFixed(4)}`
}

function formatDuration(ms: number | undefined) {
  if (!ms) return '-'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function formatTime(ts: number) {
  const d = new Date(ts)
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function fetchHistory(): Promise<HistoryEntry[]> {
  const res = await fetch('/api/dev/history')
  if (!res.ok) throw new Error()
  const data = await res.json()
  return data.map((row: {
    id: string; created_at: string; fn_id: string; fn_label: string;
    file_name?: string; results: Record<string, RunResult>; note: string
  }) => ({
    id: row.id,
    timestamp: new Date(row.created_at).getTime(),
    fnId: row.fn_id as FnId,
    fnLabel: row.fn_label,
    fileName: row.file_name,
    results: row.results,
    note: row.note,
  }))
}

async function postHistory(entry: Omit<HistoryEntry, 'id' | 'timestamp'>): Promise<string | null> {
  const res = await fetch('/api/dev/history', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fn_id: entry.fnId, fn_label: entry.fnLabel, file_name: entry.fileName, results: entry.results }),
  })
  if (!res.ok) return null
  const data = await res.json()
  return data.id
}

async function patchNote(id: string, note: string) {
  const response = await fetch(`/api/dev/history/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })
  if (!response.ok) throw new Error()
}

// ── 모델 셀 ──────────────────────────────────────────────────────────────

function ModelCell({ r }: { r: RunResult | undefined }) {
  if (!r) return <span className="text-muted-foreground">-</span>
  if (r.status === 'loading') return <Loader2 className="h-3 w-3 animate-spin text-blue-400" />
  if (r.status === 'error') return <XCircle className="h-3 w-3 text-red-400" />
  return (
    <div className="text-right">
      <p className="font-semibold text-blue-600 dark:text-blue-400">{formatCost(r.cost)}</p>
      <p className="text-[13px] text-muted-foreground">{formatDuration(r.durationMs)}</p>
    </div>
  )
}

// ── 히스토리 행 ──────────────────────────────────────────────────────────

function HistoryRow({
  entry,
  onDelete, deleting,
  onNoteChange,
}: {
  entry: HistoryEntry
  onDelete: () => void
  deleting: boolean
  onNoteChange: (note: string) => Promise<void>
}) {
  const [expanded, setExpanded] = useState(false)
  const [editingNote, setEditingNote] = useState(false)
  const [noteVal, setNoteVal] = useState(entry.note)
  const noteRef = useRef<HTMLInputElement>(null)

  const doneResults = Object.entries(entry.results).filter(([, r]) => r?.status === 'done')

  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  async function commitNote() {
    if (saving) return
    setSaving(true)
    setFailed(false)
    try {
      if (entry.note !== noteVal) await onNoteChange(noteVal)
      setEditingNote(false)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <tr
        className="cursor-pointer border-b border-gray-50 transition-colors hover:bg-gray-50 dark:border-white/5 dark:hover:bg-slate-700/50"
        onClick={() => setExpanded((v) => !v)}
      >
        {/* 시간 */}
        <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500 dark:text-slate-400">
          {formatTime(entry.timestamp)}
        </td>
        {/* 함수 */}
        <td className="px-4 py-3">
          <span className="rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
            {entry.fnLabel}
          </span>
        </td>
        {/* 파일명 */}
        <td className="max-w-[120px] truncate px-4 py-3 text-xs text-gray-500 dark:text-slate-400">
          {entry.fileName ?? <span className="text-gray-300">-</span>}
        </td>
        {/* 모델별 비용 */}
        {MODELS.map((m) => (
          <td key={m.id} className="px-4 py-3 text-xs">
            <ModelCell r={entry.results[m.id]} />
          </td>
        ))}
        {/* 메모 */}
        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
          {editingNote ? (
            <>
            <FieldInput aria-label="실행 메모" readOnly={saving}
              ref={noteRef}
              value={noteVal}
              onChange={(e) => setNoteVal(e.target.value)}
              onBlur={commitNote}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
              className="w-full rounded-lg border border-blue-300 bg-white px-2 py-1 text-xs outline-none dark:bg-slate-700 dark:text-white"
              autoFocus
            />
            {saving && <span role="status">저장 중…</span>}
            {failed && <AlertMessage as="span">저장 실패 · 메모를 다시 편집해 주세요.</AlertMessage>}
            </>
          ) : (
            <ActionControl
              onClick={() => { setEditingNote(true); setTimeout(() => noteRef.current?.focus(), 0) }}
              className="flex min-h-11 min-w-11 items-center gap-1 text-sm text-muted-foreground hover:text-gray-700 dark:hover:text-gray-200"
            >
              {entry.note || <span className="text-gray-300 dark:text-slate-600">메모 추가</span>}
              <Pencil className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100" />
            </ActionControl>
          )}
        </td>
        {/* 액션 */}
        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-1">
            <ActionControl aria-label="결과 상세" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="grid size-11 place-items-center rounded text-muted-foreground hover:text-gray-700 dark:hover:text-gray-200">
              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </ActionControl>
            <ActionControl disabled={deleting || saving} aria-label="실행 기록 삭제" onClick={onDelete} className="grid size-11 place-items-center rounded text-muted-foreground hover:text-red-500">
              <Trash2 className="h-3 w-3" />
            </ActionControl>
          </div>
        </td>
      </tr>

      {/* 펼쳐진 상세 */}
      {expanded && doneResults.length > 0 && (
        <tr className="border-b border-gray-50 dark:border-white/5">
          <td colSpan={5 + MODELS.length} className="bg-gray-50/50 px-4 py-3 dark:bg-slate-900/30">
            <div className="grid gap-3 sm:grid-cols-3">
              {MODELS.map((model) => {
                const r = entry.results[model.id]
                if (r?.status !== 'done') return null
                return (
                  <div key={model.id} className="rounded-xl bg-white p-3 dark:bg-slate-800">
                    <div className="mb-2 flex items-center gap-1.5">
                      <span className={cn('h-2 w-2 rounded-full', model.color)} />
                      <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{model.label}</span>
                      <span className="ml-auto text-[13px] text-muted-foreground">
                        in {r.inputTokens?.toLocaleString() ?? '미확인'} / out {r.outputTokens?.toLocaleString() ?? '미확인'}
                      </span>
                    </div>
                    <pre className="max-h-60 overflow-auto rounded-lg bg-gray-50 p-2 text-[13px] leading-relaxed text-gray-600 dark:bg-slate-900 dark:text-gray-300">
                      {JSON.stringify(r.result, null, 2)}
                    </pre>
                  </div>
                )
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// ── 메인 페이지 ────────────────────────────────────────────────────────────

export default function ModelCompare() {
  const [selectedFn, setSelectedFn] = useState<FnId>('parseAnswerSheet')
  const [selectedModels, setSelectedModels] = useState<Set<ModelId>>(
    new Set(MODELS.slice(0, 3).map((model) => model.id))
  )
  const [file, setFile] = useState<File | null>(null)
  const [jsonInput, setJsonInput] = useState('')
  const [results, setResults] = useState<Partial<Record<ModelId, RunResult>>>({})
  const [isRunning, setIsRunning] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [reading, setReading] = useState(true)
  useEffect(() => {
    let active = true
    fetchHistory().then(rows => {
      if (active) setHistory(rows)
    }).catch(() => {
      if (active) setNotice('실행 기록을 불러오지 못했습니다.')
    }).finally(() => { if (active) setReading(false) })
    return () => { active = false }
  }, [attempt])

  const currentFn = FUNCTIONS.find((f) => f.id === selectedFn)!

  const toggleModel = (id: ModelId) => {
    setSelectedModels((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        if (next.size === 1) return prev
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }


  const reset = () => {
    setResults({})
    setFile(null)
    setJsonInput('')
  }

  const run = async () => {
    if (isRunning || reading || deleting || selectedModels.size === 0) return
    if (currentFn.inputType === 'file' && !file) return
    if (currentFn.inputType === 'json' && !jsonInput.trim()) return

    setIsRunning(true)
    setNotice('')

    const loadingState: Partial<Record<ModelId, RunResult>> = {}
    for (const m of selectedModels) {
      loadingState[m] = { status: 'loading', inputTokens: null, outputTokens: null, cost: null, durationMs: 0 }
    }
    setResults(loadingState)

    let fileData: string | undefined
    let mimeType: string | undefined
    if (currentFn.inputType === 'file' && file) {
      const converted = await fileToBase64(file)
      fileData = converted.data
      mimeType = converted.mimeType
    }

    const finalResults: Partial<Record<ModelId, RunResult>> = {}

    const promises = [...selectedModels].map(async (modelId) => {
      await runOrReport(async () => {
        const res = await fetch('/api/dev/compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fn: selectedFn,
            model: modelId,
            fileData,
            mimeType,
            jsonInput: currentFn.inputType === 'json' ? jsonInput : undefined,
          }),
        })
        const json = await res.json()
        const data = json.data ?? json
        const r: RunResult = data.error
          ? { status: 'error', error: data.error, inputTokens: data.inputTokens ?? null, outputTokens: data.outputTokens ?? null, cost: data.cost ?? null, durationMs: data.durationMs ?? 0 }
          : { status: 'done', result: data.result, inputTokens: data.inputTokens ?? null, outputTokens: data.outputTokens ?? null, cost: data.cost ?? null, durationMs: data.durationMs }
        finalResults[modelId] = r
        setResults((prev) => ({ ...prev, [modelId]: r }))
      }, (e) => {
        const r: RunResult = { status: 'error', error: errorMessage(e, '요청 실패'), inputTokens: null, outputTokens: null, cost: null, durationMs: 0 }
        finalResults[modelId] = r
        setResults((prev) => ({ ...prev, [modelId]: r }))
      })
    })

    await Promise.all(promises)
    // 히스토리 저장 (완료된 결과가 하나라도 있을 때)
    const hasDone = Object.values(finalResults).some((r) => r?.status === 'done')
    if (hasDone) {
      const newId = await postHistory({
        fnId: selectedFn,
        fnLabel: currentFn.label,
        fileName: file?.name,
        results: finalResults,
        note: '',
      }).catch(() => null)
      if (!newId) setNotice('비교 결과는 아래에 있습니다. 실행 기록 저장을 확인하지 못했습니다.')
      if (newId) {
        const entry: HistoryEntry = {
          id: newId,
          timestamp: Date.now(),
          fnId: selectedFn,
          fnLabel: currentFn.label,
          fileName: file?.name,
          results: finalResults,
          note: '',
        }
        setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY))
      }
    }
    setIsRunning(false)
  }

  async function deleteEntry(entry?: HistoryEntry) {
    const target = entry ? entry.fnLabel + ' 실행 기록 하나를' : '화면에 보이지 않는 기록을 포함해 내 실행 기록 전체를'
    if (deleting || isRunning || !await confirmAction(target + ' 삭제할까요? 되돌릴 수 없습니다.')) return
    setDeleting(true)
    setNotice('')
    try {
      const res = await fetch('/api/dev/history' + (entry ? '/' + entry.id : ''), { method: 'DELETE' })
      if (!res.ok) throw new Error()
      setHistory(prev => entry ? prev.filter(row => row.id !== entry.id) : [])
    } catch {
      setNotice('삭제 결과를 확인할 수 없습니다. 기록을 다시 불러와 주세요.')
    } finally {
      setDeleting(false)
    }
  }

  const updateNote = async (id: string, note: string) => {
    await patchNote(id, note)
    setHistory((prev) => prev.map((e) => e.id === id ? { ...e, note } : e))
  }

  const canRun =
    selectedModels.size > 0 &&
    !isRunning && !reading && !deleting &&
    (currentFn.inputType === 'file' ? !!file : !!jsonInput.trim())

  return (
    <div className="space-y-6">
        {/* 함수 선택 */}
        <div className="rounded-panel bg-card p-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">API 함수</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FUNCTIONS.map((fn) => (
              <ActionControl
                key={fn.id} disabled={isRunning} aria-pressed={selectedFn === fn.id}
                onClick={() => { setSelectedFn(fn.id as FnId); setResults({}) }}
                className={cn(
                  'rounded-xl px-3 py-3 text-left transition-all',
                  selectedFn === fn.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-gray-50 text-gray-700 hover:bg-gray-100 dark:bg-slate-700 dark:text-gray-200 dark:hover:bg-slate-600'
                )}
              >
                <p className="text-sm font-semibold">{fn.label}</p>
                <p className={cn('mt-0.5 text-[13px] leading-tight', selectedFn === fn.id ? 'text-primary-foreground' : 'text-muted-foreground')}>
                  {fn.desc}
                </p>
              </ActionControl>
            ))}
          </div>
        </div>

        {/* 입력 + 모델 선택 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* 입력 */}
          <div className="rounded-panel bg-card p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">입력</p>
            {currentFn.inputType === 'file' ? (
              <fieldset disabled={isRunning} className="min-w-0"><FileUpload label="분석 파일 선택" description="PDF 또는 이미지" accept={currentFn.accept ?? '.pdf,image/*'} inputRef={fileInputRef} fileName={file?.name} onChange={(e) => e.target.files?.[0] && setFile(e.target.files[0])} /></fieldset>
            ) : (
              <FieldTextarea
                aria-label="분석할 JSON" readOnly={isRunning}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder={currentFn.placeholder}
                className="h-48 w-full resize-none rounded-xl bg-gray-50 p-3 font-mono text-xs text-gray-700 outline-none focus:ring-2 focus:ring-blue-400 dark:bg-slate-700 dark:text-gray-200"
              />
            )}
          </div>

          {/* 모델 선택 */}
          <div className="rounded-panel bg-card p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">모델 선택</p>
            <div className="space-y-2">
              {MODELS.map((model) => {
                const selected = selectedModels.has(model.id)
                return (
                  <ActionControl
                    key={model.id} disabled={isRunning} aria-pressed={selected}
                    onClick={() => toggleModel(model.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-all',
                      selected ? 'bg-blue-50 dark:bg-blue-900/30' : 'bg-muted'
                    )}
                  >
                    <span className={cn('h-3 w-3 rounded-full', model.color)} />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{model.label}</p>
                      <p className="text-[13px] text-muted-foreground">
                        {model.pricing ? `in $${model.pricing.input} / out $${model.pricing.output} per 1M` : '요금 미확인'}
                      </p>
                    </div>
                    <div className={cn('h-4 w-4 rounded border-2 transition-colors', selected ? 'border-blue-600 bg-blue-600' : 'border-gray-300 dark:border-slate-500')}>
                      {selected && (
                        <svg viewBox="0 0 12 12" fill="none" className="h-full w-full p-0.5">
                          <path d="M2 6l3 3 5-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </div>
                  </ActionControl>
                )
              })}
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                onClick={run}
                disabled={!canRun}
                className="min-h-11 flex-1 gap-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95 disabled:opacity-40"
              >
                {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {isRunning ? '비교 중…' : '비교 실행'}
              </Button>
              <Button variant="outline" aria-label="입력 초기화" onClick={reset} disabled={isRunning} className="size-11 rounded-xl">
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* 현재 실행 결과 (로딩 중에만 표시) */}
        {isRunning && Object.keys(results).length > 0 && (
          <div className="rounded-panel bg-card p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">실행 중</p>
            <div className="flex gap-4">
              {MODELS.filter((m) => selectedModels.has(m.id)).map((model) => {
                const r = results[model.id]
                return (
                  <div key={model.id} className="flex items-center gap-2 text-sm">
                    <span className={cn('h-2 w-2 rounded-full', model.color)} />
                    <span className="text-gray-600 dark:text-gray-300">{model.label}</span>
                    {r?.status === 'loading' && <Loader2 className="h-3 w-3 animate-spin text-blue-400" />}
                    {r?.status === 'done' && <CheckCircle2 className="h-3 w-3 text-emerald-500" />}
                    {r?.status === 'error' && <XCircle className="h-3 w-3 text-red-500" />}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {(reading || deleting) && <p role="status">{reading ? '실행 기록 불러오는 중…' : '기록 삭제 중…'}</p>}
        {notice && <AlertMessage as="div">{notice} <ActionControl className="min-h-11 px-3 underline" disabled={isRunning || reading || deleting}
          onClick={() => {setReading(true); setNotice(''); setAttempt(n => n + 1)}}>기록 다시 불러오기</ActionControl></AlertMessage>}
        {history.length > 0 && (
          <div className="rounded-2xl bg-card">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-white/5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                실행 히스토리 ({history.length})
              </p>
              <ActionControl
                disabled={deleting || isRunning || reading} onClick={() => deleteEntry()}
                className="min-h-11 text-sm text-muted-foreground hover:text-destructive"
              >
                전체 삭제
              </ActionControl>
            </div>
            <div className="overflow-x-auto">
              <DataTable className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-50 dark:border-white/5">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">시간</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">함수</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">파일</th>
                    {MODELS.map((m) => (
                      <th key={m.id} className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                        <div className="flex items-center justify-end gap-1">
                          <span className={cn('h-1.5 w-1.5 rounded-full', m.color)} />
                          {m.label}
                        </div>
                      </th>
                    ))}
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">메모</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry) => (
                    <HistoryRow
                      key={entry.id}
                      entry={entry}
                      deleting={deleting || isRunning || reading} onDelete={() => deleteEntry(entry)}
                      onNoteChange={(note) => updateNote(entry.id, note)}
                    />
                  ))}
                </tbody>
              </DataTable>
            </div>
          </div>
        )}
    </div>
  )
}
