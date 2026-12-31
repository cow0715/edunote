'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { confirmAction } from '@/components/ui/confirm-action'

import { bankChoiceText } from '@/lib/bank-numbered-text'

import { BankSourceImages } from './source-images'

import { bankDisplayText, bankExplanationText } from '@/lib/exam-bank-format'
import { readablePassage } from '@/lib/material-display'
import { memo, useState, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from '@/components/ui/feedback'
import { Trash2, Copy, ChevronRight, Plus, Pencil, Loader2, BookOpen } from 'lucide-react'
import { QUESTION_TYPE_LABELS, DIFFICULTY_STYLE } from './constants'
import { MarkdownText, buildQuestionCopyText, buildQuestionCopyHtml, buildExplanationCopyText, buildExplanationCopyHtml, copyRich } from './markdown'
import { QuestionEditDialog } from './question-edit-dialog'
import type { ExamBankQuestion } from './types'
import { questionSourceLabel } from '@/lib/book-pdf/labels'

// ── 문항 목록 (펼침) ──────────────────────────────────────────────────────

export function QuestionList({ examId, bookMode = false }: { examId: string; bookMode?: boolean }) {
  const queryClient = useQueryClient()
  const [editTarget, setEditTarget] = useState<ExamBankQuestion | null | 'new'>(null)

  const { data: questions, isLoading, error, refetch } = useQuery<ExamBankQuestion[]>({
    queryKey: ['exam-bank-questions', examId],
    queryFn: async () => {
      const response = await fetch(`/api/exam-bank/${examId}/questions`)
      if (!response.ok) throw new Error('문항을 불러오지 못했습니다.')
      return response.json()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (qid: string) =>
      fetch(`/api/exam-bank/${examId}/questions/${qid}`, { method: 'DELETE' }).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['exam-bank-questions', examId] })
      queryClient.invalidateQueries({ queryKey: ['exam-bank'] })
      toast.success('문항이 삭제되었습니다')
    },
  })

  return (
    <div className="px-4 py-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{questions?.length ?? 0}문항</p>
        <Button size="sm" variant="outline" onClick={() => setEditTarget('new')}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          문항 추가
        </Button>
      </div>

      {error && <AlertMessage as="div"><p>{error.message}</p><Button variant="outline" onClick={() => void refetch()}>다시 불러오기</Button></AlertMessage>}
      {isLoading && <ViewStatus loading className="text-sm text-muted-foreground">문항 로딩 중...</ViewStatus>}
      {!isLoading && !questions?.length && <p className="text-sm text-muted-foreground">문항 없음</p>}

      <div className="space-y-3">
        {questions?.map((q) => (
          <QuestionCard
            key={q.id}
            question={q}
            onEdit={() => setEditTarget(q)}
            onDelete={async () => {
              if (await confirmAction(`${q.source_label ?? `${q.question_number}번`} 문항을 삭제하시겠습니까?`)) {
                deleteMutation.mutate(q.id)
              }
            }}
          />
        ))}
      </div>

      <QuestionEditDialog
        examId={examId}
        bookMode={bookMode}
        target={editTarget}
        onClose={() => setEditTarget(null)}
      />
    </div>
  )
}

// ── 문항 카드 ─────────────────────────────────────────────────────────────

// memo: 검색 결과는 무한스크롤로 150개 이상 쌓이므로 체크박스 하나를 눌러도
// props 가 바뀐 카드(선택 토글된 1개)만 리렌더되도록 한다.
// 그러려면 부모가 내려주는 콜백은 안정적이어야 하고(useCallback), 선택 상태는
// Set 이 아닌 boolean 으로 내려야 한다.
export const QuestionCard = memo(function QuestionCard({
  question: q,
  showExamInfo,
  onEdit,
  onDelete,
  selectable,
  selected,
  onToggleSelect,
}: {
  question: ExamBankQuestion
  showExamInfo?: boolean
  onEdit?: () => void
  onDelete?: () => void
  selectable?: boolean
  selected?: boolean
  onToggleSelect?: (id: string) => void
}) {
  const [showExplanation, setShowExplanation] = useState(false)
  const [editingExplanation, setEditingExplanation] = useState(false)
  const [expDraft, setExpDraft] = useState({
    intent: q.explanation_intent ?? '',
    translation: q.explanation_translation ?? '',
    solution: q.explanation_solution ?? '',
    vocabulary: q.explanation_vocabulary ?? '',
  })
  const queryClient = useQueryClient()
  const hasExplanation = !!(q.explanation_intent || q.explanation_translation || q.explanation_solution || q.explanation_vocabulary)

  const startEditExplanation = () => {
    setExpDraft({
      intent: q.explanation_intent ?? '',
      translation: q.explanation_translation ?? '',
      solution: q.explanation_solution ?? '',
      vocabulary: q.explanation_vocabulary ?? '',
    })
    setEditingExplanation(true)
    setShowExplanation(true)
  }

  // useMutation: try/finally 를 쓰면 React Compiler 가 이 memo 컴포넌트를 컴파일하지 않는다(finally 미지원).
  const saveExplanationMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/exam-bank/${q.exam_bank_id}/questions/${q.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          explanation_intent: expDraft.intent || null,
          explanation_translation: expDraft.translation || null,
          explanation_solution: expDraft.solution || null,
          explanation_vocabulary: expDraft.vocabulary || null,
        }),
      })
      if (!res.ok) throw new Error('저장 실패')
      await queryClient.invalidateQueries({ queryKey: ['exam-bank-questions', q.exam_bank_id] })
    },
    onSuccess: () => setEditingExplanation(false),
    onError: () => toast.error('해설 저장에 실패했습니다'),
  })
  const expSaving = saveExplanationMutation.isPending
  const saveExplanation = () => saveExplanationMutation.mutate()

  // 시험 출처 레이블 (복사 헤더용)
  const examLabel = questionSourceLabel(q)

  const buildQuestionText = useCallback(() => {
    return buildQuestionCopyText(q, examLabel)
  }, [q, examLabel])

  const buildQuestionHtml = useCallback(() => {
    return buildQuestionCopyHtml(q, examLabel)
  }, [q, examLabel])

  const buildExplanationText = useCallback(() => buildExplanationCopyText(q, examLabel), [q, examLabel])
  const buildExplanationHtml = useCallback(() => buildExplanationCopyHtml(q, examLabel), [q, examLabel])

  const copyQuestion = useCallback(async () => {
    await copyRich(buildQuestionText(), buildQuestionHtml())
    toast.success('문제 복사 완료')
  }, [buildQuestionText, buildQuestionHtml])

  const copyExplanation = useCallback(async () => {
    await copyRich(buildExplanationText(), buildExplanationHtml())
    toast.success('해설 복사 완료')
  }, [buildExplanationText, buildExplanationHtml])

  const copyBoth = useCallback(async () => {
    const plain = buildQuestionText() + '\n\n' + buildExplanationText()
    const html = buildQuestionHtml() + buildExplanationHtml()
    await copyRich(plain, html)
    toast.success('문제+해설 복사 완료')
  }, [buildQuestionText, buildQuestionHtml, buildExplanationText, buildExplanationHtml])

  const diffStyle = q.difficulty ? (DIFFICULTY_STYLE[q.difficulty] ?? DIFFICULTY_STYLE['중상']) : null

  // 정답 번호 (①→1, ②→2, ...)
  const answerIdx = q.answer ? ['①','②','③','④','⑤'].indexOf(q.answer) : -1

  // 선택률 인라인 표시 여부
  const hasChoiceRates = q.choice_rates && q.choice_rates.some((r) => r != null)

  return (
    <div className="min-w-0 rounded-panel bg-card overflow-hidden [overflow-wrap:anywhere]">
      {/* 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-3">
        <div className="flex min-w-0 flex-1 basis-44 flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          {/* 선택 체크박스 */}
          {selectable && (
            <label className="-mx-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center"><Checkbox
              checked={!!selected}
              onCheckedChange={() => onToggleSelect?.(q.id)}
              aria-label="선택"
              className="shrink-0"
            /></label>
          )}
          {/* 문항번호 */}
          <span className="flex items-center justify-center w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold shrink-0">
            {q.source_label ? '교재' : q.question_number}
          </span>
          {q.source_label && <span className="text-xs font-medium text-gray-700">{q.source_label}</span>}
          {/* 유형 */}
          <span className="text-xs font-medium text-gray-500 bg-gray-100 rounded-full px-2.5 py-0.5">
            {QUESTION_TYPE_LABELS[q.question_type] || q.question_type}
          </span>
          {/* 난이도 칩 */}
          {diffStyle && (
            <span className={`flex items-center gap-1.5 text-xs font-medium rounded-full px-2.5 py-0.5 ${diffStyle.bg} ${diffStyle.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${diffStyle.dot}`} />
              {q.difficulty}
            </span>
          )}
          {/* 배점 */}
          {q.points && (
            <span className="text-xs text-muted-foreground font-medium">{q.points}점</span>
          )}
          {/* 정답률 */}
          {q.correct_rate != null && (
            <span className="text-xs text-[var(--share-blue-deep)] font-semibold">정답률 {q.correct_rate}%</span>
          )}
          {/* 출처 */}
          {showExamInfo && q.exam_bank && (
            <span className="text-xs text-muted-foreground">
              {q.source_label || q.exam_bank.material_kind === 'textbook' ? q.exam_bank.title : `${q.exam_bank.exam_year}년 ${q.exam_bank.exam_month}월 고${q.exam_bank.grade} ${q.exam_bank.source}`}
            </span>
          )}
        </div>
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5">
          {q.source_document_id && <a className="inline-flex min-h-11 items-center px-2 text-sm text-[var(--share-blue-deep)]" href={`/api/book-pdf/${q.source_document_id}/source?page=${q.source_pages?.[0] ?? 1}`} target="_blank" rel="noreferrer">원본 PDF</a>}
          {/* 복사 드롭다운 */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <ActionControl treatment="icon" aria-label="문항 복사" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-0.5 p-1.5 rounded-xl text-muted-foreground hover:text-gray-700 hover:bg-gray-100 transition-colors">
                <Copy className="h-3.5 w-3.5" />
                <ChevronRight className="h-2.5 w-2.5 rotate-90" />
              </ActionControl>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="text-sm">
              <DropdownMenuItem onClick={copyQuestion}>문제만</DropdownMenuItem>
              <DropdownMenuItem onClick={copyExplanation} disabled={!hasExplanation}>
                해설만
              </DropdownMenuItem>
              <DropdownMenuItem onClick={copyBoth} disabled={!hasExplanation}>
                문제 + 해설
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {onEdit && (
            <ActionControl treatment="icon" aria-label="문항 수정" onClick={onEdit} className="grid size-11 place-items-center rounded-xl text-muted-foreground hover:text-gray-700 hover:bg-gray-100 transition-colors">
              <Pencil className="h-3.5 w-3.5" />
            </ActionControl>
          )}
          {onDelete && (
            <ActionControl treatment="icon" aria-label="문항 삭제" onClick={onDelete} className="grid size-11 place-items-center rounded-xl text-muted-foreground hover:text-red-500 hover:bg-red-50 transition-colors">
              <Trash2 className="h-3.5 w-3.5" />
            </ActionControl>
          )}
        </div>
      </div>

      <div className="px-4 pb-4 space-y-3">
        {/* 발문 */}
        <p className="text-sm font-medium text-gray-800 leading-relaxed">
          <MarkdownText text={bankDisplayText(q.question_text)} />
        </p>

        {/* 지문 */}
        {q.passage && (
          <div className="rounded-xl bg-gray-50 border border-gray-100 px-4 py-3">
            <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-wrap text-left">
              <MarkdownText text={readablePassage(bankDisplayText(q.passage))} />
            </p>
          </div>
        )}

        <BankSourceImages question={q} />

        {/* 선지 */}
        {q.choices.length > 0 && (
          <div className="space-y-1">
            {q.choices.map((c, i) => {
              const isAnswer = i === answerIdx
              return (
                <div
                  key={i}
                  data-bank-choice=""
                  className={`flex min-w-0 items-start gap-2 rounded-xl px-3 py-1.5 text-sm transition-colors ${
                    isAnswer ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-600'
                  }`}
                >
                  <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{bankChoiceText(c).replace(/^([①-⑤]) +/, '$1\u00a0')}</span>
                  {/* 선지별 선택률 */}
                  {hasChoiceRates && q.choice_rates?.[i] != null && (
                    <span data-choice-rate="" className={`shrink-0 text-xs tabular-nums ${isAnswer ? 'text-[var(--share-blue-deep)] font-semibold' : 'text-muted-foreground'}`}>
                      {q.choice_rates[i]}%
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* 해설 토글 */}
        <div className="flex items-center gap-2">
          {hasExplanation && (
            <ActionControl
              onClick={() => setShowExplanation(!showExplanation)}
              className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-[var(--share-blue-deep)]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {showExplanation ? '해설 접기' : '해설 보기'}
            </ActionControl>
          )}
          {!editingExplanation && (
            <ActionControl
              onClick={startEditExplanation}
              className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <Pencil className="h-3 w-3" />
              해설 수정
            </ActionControl>
          )}
        </div>
        {showExplanation && (
          <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-3 space-y-2.5">
            {editingExplanation ? (
              <>
                {[
                  { key: 'intent', label: '출제의도' },
                  { key: 'translation', label: '해석' },
                  { key: 'solution', label: '풀이' },
                  { key: 'vocabulary', label: 'Words & Phrases' },
                ].map(({ key, label }) => (
                  <div key={key}>
                    <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">{label}</span>
                    <FieldTextarea
                      className="mt-0.5 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-gray-700 leading-relaxed resize-y focus:outline-none focus:ring-1 focus:ring-amber-400"
                      rows={key === 'translation' ? 6 : key === 'vocabulary' ? 3 : 3}
                      value={expDraft[key as keyof typeof expDraft]}
                      onChange={(e) => setExpDraft((d) => ({ ...d, [key]: e.target.value }))}
                    />
                  </div>
                ))}
                <div className="flex gap-2 pt-1">
                  <ActionControl treatment="surface"
                    onClick={saveExplanation}
                    disabled={expSaving}
                    className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-600 disabled:opacity-50 transition-colors"
                  >
                    {expSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    저장
                  </ActionControl>
                  <ActionControl treatment="surface"
                    onClick={() => setEditingExplanation(false)}
                    disabled={expSaving}
                    className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs text-gray-500 hover:bg-[var(--control-bg)] transition-colors"
                  >
                    취소
                  </ActionControl>
                </div>
              </>
            ) : (
              <>
                {q.explanation_intent && (
                  <div>
                    <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">출제의도</span>
                    <p className="text-sm text-gray-700 mt-0.5"><MarkdownText text={readablePassage(bankExplanationText(q.explanation_intent))} /></p>
                  </div>
                )}
                {q.explanation_translation && (
                  <div>
                    <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">해석</span>
                    <p className="text-sm text-gray-600 mt-0.5 leading-relaxed whitespace-pre-wrap"><MarkdownText text={readablePassage(bankExplanationText(q.explanation_translation))} /></p>
                  </div>
                )}
                {q.explanation_solution && (
                  <div>
                    <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">풀이</span>
                    <p className="text-sm text-gray-700 mt-0.5 leading-relaxed"><MarkdownText text={readablePassage(bankExplanationText(q.explanation_solution))} /></p>
                  </div>
                )}
                {q.explanation_vocabulary && (
                  <div>
                    <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">Words &amp; Phrases</span>
                    <p className="text-sm text-gray-600 mt-0.5 leading-relaxed"><MarkdownText text={bankExplanationText(q.explanation_vocabulary)} /></p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
})
