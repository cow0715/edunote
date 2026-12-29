'use client'
import { ActionControl } from '@/components/ui/interaction'

import { questionLabel } from '@/lib/question-presentation'

import { memo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { SourceImagePreview } from '@/components/grade/source-image-preview'
import { ExamQuestion } from '@/lib/types'
import {
  formatOXStudentInput, oxChoiceLabels, oxNotation, parseOXStudentInput, type OXNotation,
} from '@/lib/ox-grading'
import { cn } from '@/lib/utils'

// ── 객관식 버튼 ────────────────────────────────────────
export const ObjectiveInput = memo(function ObjectiveInput({
  value, onChange, disabled,
}: { value: number | null; onChange: (n: number | null) => void; disabled: boolean }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <ActionControl treatment="surface"
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => onChange(value === n ? null : n)}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium transition-colors',
            value === n ? 'bg-[var(--control-selected)] text-[var(--control-on-selected)] ring-1 ring-border' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
          )}
        >
          {n}
        </ActionControl>
      ))}
    </div>
  )
})

// ── OX 입력 ────────────────────────────────────────────
export const OXInput = memo(function OXInput({
  textValue, onChange, disabled, notation = 'OX',
}: { textValue: string; onChange: (t: string) => void; disabled: boolean; notation?: OXNotation }) {
  // T/F 판단형은 수정어를 묻지 않는다 — 버튼 기호도 시험지대로 T/F 로 보여준다
  const isTF = notation === 'TF'
  const { yes, no } = oxChoiceLabels(notation)
  const { oxSelection, correction } = parseOXStudentInput(textValue)
  const isO = oxSelection === 'O'
  const isX = oxSelection === 'X'
  const currentCorr = isTF ? '' : (correction ?? '')
  // 수정어를 기억해 둔다 (X → O → X 로 되돌아올 때 복원용).
  // 렌더 중 조정 — effect 로 하면 한 박자 늦게 반영된다.
  const [rememberedCorr, setRememberedCorr] = useState(currentCorr)
  if (currentCorr && currentCorr !== rememberedCorr) setRememberedCorr(currentCorr)

  function selectO() { onChange(yes) }
  function selectX() { onChange(isTF ? no : (rememberedCorr ? `X ${rememberedCorr}` : 'X')) }
  function onCorrectionChange(v: string) {
    setRememberedCorr(v)
    onChange(v ? `X ${v}` : 'X')
  }

  return (
    <div className="flex items-center gap-2">
      <ActionControl treatment="surface"
        type="button"
        disabled={disabled}
        onClick={isO ? () => onChange('') : selectO}
        className={cn(
          'flex h-8 w-10 items-center justify-center rounded-md text-sm font-bold transition-colors',
          isO ? 'bg-[var(--control-selected)] text-[var(--control-on-selected)] ring-1 ring-border' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
        )}
      >{yes}</ActionControl>
      <ActionControl treatment="surface"
        type="button"
        disabled={disabled}
        onClick={isX ? () => onChange('') : selectX}
        className={cn(
          'flex h-8 w-10 items-center justify-center rounded-md text-sm font-bold transition-colors',
          isX ? 'bg-rose-500 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
        )}
      >{no}</ActionControl>
      {isX && !isTF && (
        <Input
          value={currentCorr}
          onChange={(e) => onCorrectionChange(e.target.value)}
          disabled={disabled}
          placeholder="수정어"
          className="h-8 w-28 text-sm"
        />
      )}
      {isO && !isTF && rememberedCorr && (
        <span className="text-xs text-gray-300 truncate max-w-24">{rememberedCorr}</span>
      )}
    </div>
  )
})

// ── 문항 유형 배지 ─────────────────────────────────────
export function StyleBadge({ style }: { style: ExamQuestion['question_style'] }) {
  const label = {
    objective:    '객관식',
    ox:           'O/X',
    subjective:   '서술형',
    multi_select: '복수',
    find_error:   '오류교정',
  }[style] ?? style
  return <span className="inline-flex h-5 items-center rounded px-1.5 text-[10px] font-medium shrink-0 bg-gray-100 text-gray-500">{label}</span>
}

function SourceImageBadge({ q }: { q: ExamQuestion }) {
  if (!q.needs_source_image) return null
  const reason = q.source_image_reason ? ` · ${q.source_image_reason}` : ''
  return (
    <span className="inline-flex h-5 items-center rounded bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">
      원본필요{reason}
    </span>
  )
}

// ── 그룹 문항 행 (sub_label a/b/c 가로 배치) ───────────
export const GroupedQuestionRow = memo(function GroupedQuestionRow({
  questions, answers, disabled, onChangeAnswer,
}: {
  questions: ExamQuestion[]
  answers: Array<{ exam_question_id: string; student_answer: number | null; is_correct?: boolean } | undefined>
  disabled: boolean
  onChangeAnswer: (questionId: string, n: number | null) => void
}) {
  const first = questions[0]
  const anyWrong = questions.some((_, i) => answers[i]?.is_correct === false)

  return (
    <div className="px-4 py-3 flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <span className={cn('text-sm font-medium', anyWrong ? 'text-red-400' : 'text-gray-700')}>
          {questionLabel(first, false)}
        </span>
        <StyleBadge style={first.question_style} />
        <SourceImageBadge q={first} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {questions.map((q, i) => {
          const answer = answers[i]
          const hasAnswer = answer?.student_answer !== null && answer?.student_answer !== undefined
          const isWrong = hasAnswer && answer?.is_correct === false
          return (
            <div key={q.id} className="flex items-center gap-1.5">
              <span className={cn('text-xs font-medium w-5 shrink-0', isWrong ? 'text-red-400' : 'text-gray-500')}>
                ({q.sub_label})
              </span>
              <ObjectiveInput
                value={answer?.student_answer ?? null}
                onChange={(n) => onChangeAnswer(q.id, n)}
                disabled={disabled}
              />
              {hasAnswer && answer?.is_correct !== undefined && (
                <span className={cn(
                  'text-xs font-medium px-1.5 py-0.5 rounded-full shrink-0',
                  answer.is_correct ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-500'
                )}>
                  {answer.is_correct ? '✓' : '✗'}
                </span>
              )}
              {q.correct_answer ? (
                <span className="text-xs text-[var(--share-blue)] font-medium shrink-0">
                  {[q.correct_answer, ...(q.extra_correct_answers ?? [])].filter((n) => n > 0).join(',')}번
                </span>
              ) : null}
            </div>
          )
        })}
      </div>
      <SourceImagePreview question={first} compact />
    </div>
  )
})

// ── 정답 표시 ───────────────────────────────────────────
export function AnswerKey({ q }: { q: ExamQuestion }) {
  let text: string | null
  if (q.question_style === 'objective') {
    if (!q.correct_answer) { text = null }
    else {
      const all = [q.correct_answer, ...(q.extra_correct_answers ?? [])].filter((n) => n > 0)
      text = all.length > 1 ? all.join(',') + '번' : `${q.correct_answer}번`
    }
  } else {
    text = q.correct_answer_text || null
  }
  if (!text) return null
  return (
    <span className="text-xs text-[var(--share-blue)] font-medium">
      정답: {text}
    </span>
  )
}

// ── 정오 칩 ────────────────────────────────────────────
export function CorrectChip({ isCorrect, needsReview, feedback }: { isCorrect: boolean | undefined; needsReview?: boolean; feedback?: string }) {
  if (isCorrect === undefined) return null
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {needsReview ? (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground shrink-0">⚠️ 검토 필요</span>
      ) : (
        <span className={cn(
          'text-xs font-medium px-2 py-0.5 rounded-full shrink-0',
          isCorrect ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-500'
        )}>
          {isCorrect ? '✓ 정답' : '✗ 오답'}
        </span>
      )}
      {feedback && <span className="text-xs text-gray-400">{feedback}</span>}
    </div>
  )
}

// ── 문항 행 ────────────────────────────────────────────
export const QuestionRow = memo(function QuestionRow({
  q, answer, disabled, onChangeAnswer, onChangeText,
}: {
  q: ExamQuestion
  answer: { student_answer: number | null; student_answer_text?: string; is_correct?: boolean; needs_review?: boolean; ai_feedback?: string } | undefined
  disabled: boolean
  onChangeAnswer: (n: number | null) => void
  onChangeText: (t: string) => void
}) {
  const label = questionLabel(q)
  const isSubjective = q.question_style === 'subjective' || q.question_style === 'find_error'
  const hasAnswer = (answer?.student_answer !== null && answer?.student_answer !== undefined) || !!answer?.student_answer_text
  const isWrong = answer?.is_correct === false
  const needsReview = answer?.needs_review === true
  const hasSourceImage = !!q.source_image_path || q.needs_source_image

  // 서술형 로컬 state — 타이핑은 로컬에서만, 부모 sync는 onBlur에만
  const externalText = answer?.student_answer_text ?? ''
  const [localText, setLocalText] = useState(externalText)
  // 부모 값이 실제로 바뀐 경우에만 로컬 입력을 덮어쓴다.
  // (타이핑 중에는 externalText 가 그대로라 덮어쓰지 않는다.)
  const [syncedExternal, setSyncedExternal] = useState(externalText)
  if (syncedExternal !== externalText) {
    setSyncedExternal(externalText)
    setLocalText(externalText)
  }

  return (
    <div className={cn('px-4 py-3', isSubjective || hasSourceImage ? 'flex flex-col gap-2' : 'flex items-center gap-3')}>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className={cn('text-sm font-medium', isWrong ? 'text-red-400 line-through' : 'text-gray-700')}>
          {label}
        </span>
        <StyleBadge style={q.question_style} />
        <SourceImageBadge q={q} />
      </div>
      <div className="flex-1 flex flex-col gap-1.5">
        <SourceImagePreview question={q} compact />
        {q.question_style === 'objective' && (
          <>
            <ObjectiveInput value={answer?.student_answer ?? null} onChange={onChangeAnswer} disabled={disabled} />
            {hasAnswer && <CorrectChip isCorrect={answer?.is_correct} />}
            <AnswerKey q={q} />
          </>
        )}
        {q.question_style === 'ox' && (() => {
          const savedText = answer?.student_answer_text?.trim() ?? ''
          const notation = oxNotation(q.correct_answer_text)
          const { oxSelection, correction } = parseOXStudentInput(savedText)
          const showsCorrection = notation === 'OX' && oxSelection === 'X'
          return (
            <>
              <OXInput textValue={savedText} onChange={onChangeText} disabled={disabled} notation={notation} />
              {savedText && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-400 shrink-0">학생 답:</span>
                  <span className={cn(
                    'text-xs font-medium px-2 py-0.5 rounded-full shrink-0',
                    answer?.is_correct ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-500'
                  )}>
                    {showsCorrection
                      ? `X${correction ? ` → ${correction}` : ''}`
                      : formatOXStudentInput(oxSelection, correction, notation)}
                    {' '}{answer?.is_correct ? '✓' : '✗'}
                  </span>
                </div>
              )}
              <AnswerKey q={q} />
            </>
          )
        })()}
        {q.question_style === 'multi_select' && (
          <>
            <Input
              value={answer?.student_answer_text ?? ''}
              onChange={(e) => onChangeText(e.target.value)}
              disabled={disabled}
              placeholder={`예: ${q.correct_answer_text ?? '1,3'}`}
              className="h-8 w-36 text-sm"
            />
            {hasAnswer && <CorrectChip isCorrect={answer?.is_correct} />}
            <AnswerKey q={q} />
          </>
        )}
        {q.question_style === 'subjective' && (() => {
          const isSymbolCorr = !!q.correct_answer_text && /^[a-z]:.+$/i.test(q.correct_answer_text.trim())
          const placeholder = isSymbolCorr
            ? `수정어만 입력 (예: ${q.correct_answer_text!.split(':')[1]?.trim()})`
            : '답안 입력'
          return (
            <>
              <Textarea
                value={localText}
                onChange={(e) => setLocalText(e.target.value)}
                onBlur={() => onChangeText(localText)}
                disabled={disabled}
                placeholder={placeholder}
                rows={2}
                className="text-sm resize-none"
              />
              {hasAnswer && <CorrectChip isCorrect={answer?.is_correct} needsReview={needsReview} feedback={answer?.ai_feedback} />}
              <AnswerKey q={q} />
            </>
          )
        })()}
        {q.question_style === 'find_error' && (() => {
          const keyExample = q.correct_answer_text?.trim() ?? ''
          return (
            <>
              <Textarea
                value={localText}
                onChange={(e) => setLocalText(e.target.value)}
                onBlur={() => onChangeText(localText)}
                disabled={disabled}
                placeholder={keyExample ? `기호:고친 표현 (예: ${keyExample})` : '기호:고친 표현'}
                rows={2}
                className="text-sm resize-none"
              />
              {hasAnswer && <CorrectChip isCorrect={answer?.is_correct} needsReview={needsReview} feedback={answer?.ai_feedback} />}
              <AnswerKey q={q} />
            </>
          )
        })()}
      </div>
    </div>
  )
})
